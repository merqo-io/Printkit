"use server";
import { revalidatePath } from "next/cache";
import { getVendorSession } from "@/lib/vendor-session";
import { getVendorCloudDriver } from "@/lib/connectors/vendor-cloud/drivers";
// eslint-disable-next-line no-restricted-imports -- RLS has no client policy for this write; the caller is verified first
import { createServiceClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/schemas";
import { dispatchJob, dispatchJobs } from "@/lib/job-dispatch";
import { insertReceiptPair } from "@/lib/print-jobs";
import { parseReceiptPayload } from "@/lib/receipt-payload";
import { printerState } from "@/lib/printers";
import { merqoUpgradeUrl } from "@/lib/upgrade-url";
import { TEST_PRINT_SOURCE_KIT } from "@/lib/test-print";
import { buildTestPrintPayload } from "@/lib/test-print-payload";
import {
  LABELS_UPGRADE_MESSAGE,
  vendorHasLabelAccess,
} from "@/lib/vendor-entitlement";

export type RemovePrinterResult = { ok: true } | { ok: false; error: string };

/**
 * Unpairs a booth's printer. The read and the delete are scoped by vendor as
 * well as location, so a forged location id removes nothing. Device
 * credentials and pairing codes go with the row (on delete cascade); queued
 * jobs are keyed to the booth, not the printer, so they stay queued for the
 * next printer.
 */
export async function removePrinter(
  locationInput: string,
): Promise<RemovePrinterResult> {
  const parsed = uuidSchema.safeParse(locationInput);
  if (!parsed.success) {
    return { ok: false, error: "Check the details and try again." };
  }
  const { user } = await getVendorSession();
  const service = await createServiceClient();

  const { data: printer, error: readError } = await service
    .from("printers")
    .select("id, connector, catalog_id, driver, device_ref")
    .eq("location_id", parsed.data)
    .eq("vendor_id", user.id)
    .maybeSingle();
  if (readError) {
    console.error("removePrinter: read failed", readError.message);
    return { ok: false, error: "Could not remove the printer." };
  }
  if (!printer) {
    return { ok: false, error: "That booth has no printer to remove." };
  }

  // Frees the serial number in the maker's account so it can be added again.
  // Best effort: a maker outage must not leave the vendor stuck with a printer
  // they asked to remove.
  if (printer.connector === "vendor_cloud" && printer.device_ref) {
    try {
      await getVendorCloudDriver(printer.driver)?.unregisterPrinter(
        printer.device_ref,
      );
    } catch (err) {
      console.error("removePrinter: unregister failed", err);
    }
  }

  const { error } = await service
    .from("printers")
    .delete()
    .eq("id", printer.id)
    .eq("vendor_id", user.id);
  if (error) {
    console.error("removePrinter: delete failed", error.message);
    return { ok: false, error: "Could not remove the printer." };
  }

  try {
    const { error: auditError } = await service.from("admin_audit").insert({
      admin_id: user.id,
      action: "printer_removed",
      target_id: printer.id,
      detail: {
        location_id: parsed.data,
        connector: printer.connector,
        catalog_id: printer.catalog_id,
      },
    });
    if (auditError)
      console.error(
        "removePrinter: admin_audit insert failed",
        auditError.message,
      );
  } catch (err) {
    console.error("removePrinter: admin_audit insert rejected", err);
  }

  revalidatePath("/dashboard/printers");
  revalidatePath("/dashboard");
  return { ok: true };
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

// Short enough that a demo re-print is not blocked, long enough that a double
// click cannot queue a stack of labels.
const TEST_PRINT_COOLDOWN_MS = 15_000;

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

type TestRefusal = { ok: false; error: string; retryAfterSeconds?: number };

/** One cooldown for test labels and test receipts, so alternating buttons cannot queue a stack. Refuses a second test send inside the cooldown, or when it cannot be checked. */
async function testCooldownRefusal(
  service: Awaited<ReturnType<typeof createServiceClient>>,
  vendorId: string,
  locationId: string,
  noun: "label" | "receipt",
): Promise<TestRefusal | null> {
  const since = new Date(Date.now() - TEST_PRINT_COOLDOWN_MS).toISOString();
  const { data: recent, error: recentError } = await service
    .from("print_jobs")
    .select("id, created_at")
    .eq("vendor_id", vendorId)
    .eq("location_id", locationId)
    .eq("source_kit", TEST_PRINT_SOURCE_KIT)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  if (recentError) {
    console.error(
      "testCooldownRefusal: recent read failed",
      recentError.message,
    );
    return { ok: false, error: `Could not send the test ${noun}.` };
  }
  if (recent && recent.length > 0) {
    const sentAt = recent[0].created_at
      ? new Date(recent[0].created_at).getTime()
      : Date.now();
    const retryAfterSeconds = Math.min(
      TEST_PRINT_COOLDOWN_MS / 1000,
      Math.max(
        1,
        Math.ceil((sentAt + TEST_PRINT_COOLDOWN_MS - Date.now()) / 1000),
      ),
    );
    return {
      ok: false,
      error: `A test ${noun} was just sent. Try again in ${retryAfterSeconds}s.`,
      retryAfterSeconds,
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

  const { data: printer, error: readError } = await service
    .from("printers")
    .select("id, display_name, last_seen_at, catalog_id")
    .eq("location_id", parsed.data)
    .eq("vendor_id", user.id)
    .maybeSingle();
  if (readError) {
    console.error("sendTestPrint: printer read failed", readError.message);
    return { ok: false, error: "Could not send the test label." };
  }
  if (!printer) {
    return { ok: false, error: "That booth has no printer to test." };
  }

  const denied = await labelAccessError(user.id);
  if (denied) return denied;

  const refused = await testCooldownRefusal(
    service,
    user.id,
    parsed.data,
    "label",
  );
  if (refused) return refused;

  const { payload, designIgnored } = await buildTestPrintPayload(
    service,
    user.id,
    parsed.data,
    printer.display_name,
  );
  const { data: job, error: insertError } = await service
    .from("print_jobs")
    .insert({
      vendor_id: user.id,
      job_type: "label",
      source_kit: TEST_PRINT_SOURCE_KIT,
      source_ref: crypto.randomUUID(),
      location_id: parsed.data,
      payload,
    })
    .select("id")
    .single();
  if (insertError || !job) {
    console.error("sendTestPrint: insert failed", insertError?.message);
    return { ok: false, error: "Could not send the test label." };
  }

  // Push-based printers (4G) only receive a job when we send it; polling
  // printers pick it up on their own, so dispatch is a no-op for them.
  try {
    await dispatchJob(job.id);
  } catch (err) {
    console.error("sendTestPrint: dispatchJob failed", err);
  }

  try {
    const { error: auditError } = await service.from("admin_audit").insert({
      admin_id: user.id,
      action: "test_print_sent",
      target_id: job.id,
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
  return {
    ok: true,
    offline:
      printerState(printer.last_seen_at, new Date(), printer.catalog_id) !==
      "online",
    designIgnored,
  };
}

export type SendTestReceiptResult =
  | { ok: true; offline: boolean }
  | {
      ok: false;
      error: string;
      upgradeUrl?: string;
      retryAfterSeconds?: number;
    };

const SAMPLE_RECEIPT_ITEMS = [
  {
    name: "鸡饭 Chicken rice",
    qty: 2,
    options: "No cucumber, extra chilli",
    price: 7,
  },
  {
    name: "Iced lemon tea with less sugar and extra lemon slices",
    qty: 1,
    price: 3.5,
  },
];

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

  const { data: printer, error: readError } = await service
    .from("printers")
    .select("id, display_name, last_seen_at, catalog_id")
    .eq("location_id", parsed.data)
    .eq("vendor_id", user.id)
    .maybeSingle();
  if (readError) {
    console.error("sendTestReceipt: printer read failed", readError.message);
    return { ok: false, error: "Could not send the test receipt." };
  }
  if (!printer) {
    return { ok: false, error: "That booth has no printer to test." };
  }

  const denied = await labelAccessError(user.id);
  if (denied) {
    return denied.upgradeUrl
      ? denied
      : { ok: false, error: "Could not send the test receipt." };
  }

  const refused = await testCooldownRefusal(
    service,
    user.id,
    parsed.data,
    "receipt",
  );
  if (refused) return refused;

  const vendorName = printer.display_name.trim().slice(0, 60);
  const sample = parseReceiptPayload({
    _printkit_receipt: "v1",
    order_number: "A042",
    ...(vendorName ? { vendor_name: vendorName } : {}),
    customer_name: "Sample customer",
    items: SAMPLE_RECEIPT_ITEMS,
    notes: "Please pack the chilli separately",
    total: 17.5,
    paid: false,
    created_at: new Date().toISOString(),
  });
  if (!sample.ok) {
    console.error("sendTestReceipt: sample invalid", sample.error);
    return { ok: false, error: "Could not send the test receipt." };
  }

  const result = await insertReceiptPair({
    vendorId: user.id,
    sourceKit: TEST_PRINT_SOURCE_KIT,
    sourceRef: crypto.randomUUID(),
    locationId: parsed.data,
    payload: sample.payload,
  });
  if (!result.ok) {
    return { ok: false, error: "Could not send the test receipt." };
  }

  try {
    await dispatchJobs([result.jobIds.customer, result.jobIds.kitchen]);
  } catch (err) {
    console.error("sendTestReceipt: dispatch failed", err);
  }

  revalidatePath("/dashboard/history");
  return {
    ok: true,
    offline:
      printerState(printer.last_seen_at, new Date(), printer.catalog_id) !==
      "online",
  };
}
