"use server";
import { revalidatePath } from "next/cache";
import { getVendorSession } from "@/lib/vendor-session";
import { readBoothPrinter, unpairPrinter } from "@/lib/replace-printer";
// eslint-disable-next-line no-restricted-imports -- RLS has no client policy for this write; the caller is verified first
import { createServiceClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/schemas";
import { merqoUpgradeUrl } from "@/lib/upgrade-url";
import { TEST_PRINT_SOURCE_KIT } from "@/lib/test-print";
import {
  readTestPrinter,
  sendTestLabelJob,
  sendTestReceiptJobs,
  testCooldownRefusal,
} from "@/lib/test-print-send";
import {
  LABELS_UPGRADE_MESSAGE,
  vendorHasLabelAccess,
} from "@/lib/vendor-entitlement";

export type RemovePrinterResult = { ok: true } | { ok: false; error: string };

/**
 * Unpairs a booth's printer. The read and the delete are scoped by vendor as
 * well as location, so a forged location id removes nothing.
 */
export async function removePrinter(
  locationInput: string,
): Promise<RemovePrinterResult> {
  const parsed = uuidSchema.safeParse(locationInput);
  if (!parsed.success) {
    return { ok: false, error: "Check the details and try again." };
  }
  const { user } = await getVendorSession();
  const current = await readBoothPrinter(user.id, parsed.data);
  if (!current) {
    return { ok: false, error: "Could not remove the printer." };
  }
  if (!current.printer) {
    return { ok: false, error: "That booth has no printer to remove." };
  }

  // "gone" is a success too: the printer the vendor wanted removed is.
  const outcome = await unpairPrinter({
    vendorId: user.id,
    locationId: parsed.data,
    printer: current.printer,
  });
  return outcome === "failed"
    ? { ok: false, error: "Could not remove the printer." }
    : { ok: true };
}

export type SendTestPrintResult =
  | { ok: true; offline: boolean; designIgnored: boolean }
  | {
      ok: false;
      error: string;
      upgradeUrl?: string;
      /** Set when the cooldown refused the send, so callers can say how long to wait. */
      retryAfterSeconds?: number;
    };

// Null means allowed. A failed lookup reads as a generic failure, not a
// denial, so a vendor with a paid plan is not told to upgrade during an outage.
async function labelAccessError(
  vendorId: string,
): Promise<{ ok: false; error: string; upgradeUrl?: string } | null> {
  const access = await vendorHasLabelAccess(vendorId);
  if (access === null) {
    return { ok: false, error: "Could not send the test label." };
  }
  if (!access) {
    return {
      ok: false,
      error: LABELS_UPGRADE_MESSAGE,
      upgradeUrl: merqoUpgradeUrl(),
    };
  }
  return null;
}

/**
 * Queues one sample label for a booth's printer, drawn from the booth's saved
 * design when it has one. It goes through the same
 * queue as real orders, so a label that prints proves the whole route works.
 * Ownership is re-derived from the session before the service-role write, and
 * a second test within 15 seconds is refused so a double click cannot print a
 * stack of labels.
 */
export async function sendTestPrint(
  locationInput: string,
): Promise<SendTestPrintResult> {
  const parsed = uuidSchema.safeParse(locationInput);
  if (!parsed.success) {
    return { ok: false, error: "Check the details and try again." };
  }
  const { user } = await getVendorSession();
  const service = await createServiceClient();

  const found = await readTestPrinter(service, user.id, parsed.data, "label");
  if (!found.ok) return found;

  const denied = await labelAccessError(user.id);
  if (denied) return denied;

  const refused = await testCooldownRefusal(
    service,
    {
      vendorId: user.id,
      locationId: parsed.data,
      sourceKit: TEST_PRINT_SOURCE_KIT,
    },
    "label",
  );
  if (refused) return refused;

  const sent = await sendTestLabelJob({
    service,
    vendorId: user.id,
    locationId: parsed.data,
    sourceKit: TEST_PRINT_SOURCE_KIT,
    printer: found.printer,
  });
  if (!sent.ok) return sent;

  try {
    const { error: auditError } = await service.from("admin_audit").insert({
      admin_id: user.id,
      action: "test_print_sent",
      target_id: sent.jobId,
      detail: { location_id: parsed.data },
    });
    if (auditError)
      console.error(
        "sendTestPrint: admin_audit insert failed",
        auditError.message,
      );
  } catch (err) {
    console.error("sendTestPrint: admin_audit insert rejected", err);
  }

  revalidatePath("/dashboard/history");
  return { ok: true, offline: sent.offline, designIgnored: sent.designIgnored };
}

export type SendTestReceiptResult =
  | { ok: true; offline: boolean }
  | {
      ok: false;
      error: string;
      upgradeUrl?: string;
      retryAfterSeconds?: number;
    };

/**
 * Queues a sample order as the customer and kitchen copies a real receipt
 * order produces, so a demo shows both on the booth's printer.
 */
export async function sendTestReceipt(
  locationInput: string,
): Promise<SendTestReceiptResult> {
  const parsed = uuidSchema.safeParse(locationInput);
  if (!parsed.success) {
    return { ok: false, error: "Check the details and try again." };
  }
  const { user } = await getVendorSession();
  const service = await createServiceClient();

  const found = await readTestPrinter(service, user.id, parsed.data, "receipt");
  if (!found.ok) return found;

  const denied = await labelAccessError(user.id);
  if (denied) {
    return denied.upgradeUrl
      ? denied
      : { ok: false, error: "Could not send the test receipt." };
  }

  const refused = await testCooldownRefusal(
    service,
    {
      vendorId: user.id,
      locationId: parsed.data,
      sourceKit: TEST_PRINT_SOURCE_KIT,
    },
    "receipt",
  );
  if (refused) return refused;

  const sent = await sendTestReceiptJobs({
    vendorId: user.id,
    locationId: parsed.data,
    sourceKit: TEST_PRINT_SOURCE_KIT,
    printer: found.printer,
  });
  if (!sent.ok) return sent;

  revalidatePath("/dashboard/history");
  return sent;
}
