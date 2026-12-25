"use server";
import type { ActionResult } from "@merqo/ui/kit-api";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/access";
import { runAdminAction } from "@/lib/admin/runner";
import { isShowcaseVendor } from "@/lib/admin/showcase";
import { createPrinter, getPrinterByLocation } from "@/lib/printers";
import { mintDeviceCredential } from "@/lib/device-credentials";
// eslint-disable-next-line no-restricted-imports -- RLS has no client policy for this write; the caller is verified first
import { createServiceClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/schemas";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";
import {
  readTestPrinter,
  sendTestLabelJob,
  sendTestReceiptJobs,
  testCooldownRefusal,
} from "@/lib/test-print-send";

type Started = { token: string; printerId: string };

// Vendors see this name, so it must not read as a test fixture.
const PRINTER_NAME = "Label printer";
const OLD_PRINTER_NAME = "Virtual printer";
// One message for every refusal, so it cannot reveal whether a booth exists.
const NOT_AVAILABLE = "That booth is not available. Reload the page.";

async function mayAttach(
  booth: { vendor_id: string; source_kit: string },
  adminId: string,
): Promise<boolean> {
  if (booth.vendor_id === adminId) return true;
  return (
    booth.source_kit !== BENCH_SOURCE_KIT && isShowcaseVendor(booth.vendor_id)
  );
}

async function renameOldPrinter(
  service: Awaited<ReturnType<typeof createServiceClient>>,
  printerId: string,
): Promise<void> {
  const { error } = await service
    .from("printers")
    .update({ display_name: PRINTER_NAME })
    .eq("id", printerId);
  if (error) console.error("virtual printer rename failed", error.message);
}

/**
 * Attaches a virtual printer to a booth of the admin or of a showcase account
 * and hands back its device token. Never any other vendor's booth: it claims
 * that booth's real labels.
 */
export async function startVirtualPrinter(
  locationInput: string,
): Promise<ActionResult<Started>> {
  const { user } = await requireAdmin();
  const parsedLocation = uuidSchema.safeParse(locationInput);
  if (!parsedLocation.success)
    return { success: false, error: "Unknown booth." };
  const locationId = parsedLocation.data;

  const service = await createServiceClient();
  const { data: location, error } = await service
    .from("print_locations")
    .select("vendor_id, source_kit")
    .eq("id", locationId)
    .eq("active", true)
    .maybeSingle();

  if (error) {
    console.error("virtual printer booth read failed", error.message);
    return { success: false, error: "Could not check that booth. Try again." };
  }
  if (!location || !(await mayAttach(location, user.id))) {
    return { success: false, error: NOT_AVAILABLE };
  }
  const vendorId = location.vendor_id;
  const showcase = vendorId !== user.id;

  const existing = await getPrinterByLocation(locationId);
  if (existing && existing.catalog_id !== "virtual") {
    return {
      success: false,
      error: "That booth already has a real printer set up.",
    };
  }

  // The device token is only returned: it never goes into the audit detail.
  return runAdminAction<Started>(
    "printkit.virtual_printer.start",
    {
      targetId: locationId,
      detail: { printerId: existing?.id ?? null, vendorId, showcase },
    },
    async () => {
      if (existing?.display_name === OLD_PRINTER_NAME) {
        await renameOldPrinter(service, existing.id);
      }

      const printer =
        existing ??
        (await createPrinter({
          vendorId,
          locationId,
          catalogId: "virtual",
          displayName: PRINTER_NAME,
        }));
      if (!printer) {
        return {
          success: false,
          error: "Could not create the virtual printer.",
        };
      }

      const token = await mintDeviceCredential(
        printer.id,
        "cloudprnt_url_token",
      );
      if (!token) {
        return {
          success: false,
          error: "Could not create the printer's token.",
        };
      }
      return { success: true, token, printerId: printer.id };
    },
  );
}

const kindSchema = z.enum(["label", "receipt"]);

/** A sample print on the admin's own bench booth, never anyone else's booth. */
export async function sendBenchTestPrint(
  locationInput: string,
  kindInput: "label" | "receipt",
): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const parsedLocation = uuidSchema.safeParse(locationInput);
  const parsedKind = kindSchema.safeParse(kindInput);
  if (!parsedLocation.success || !parsedKind.success)
    return { success: false, error: "Check the details and try again." };
  const locationId = parsedLocation.data;
  const kind = parsedKind.data;

  const service = await createServiceClient();
  const { data: booth, error } = await service
    .from("print_locations")
    .select("id")
    .eq("id", locationId)
    .eq("vendor_id", user.id)
    .eq("source_kit", BENCH_SOURCE_KIT)
    .eq("active", true)
    .maybeSingle();
  if (error) {
    console.error("bench test print booth read failed", error.message);
    return { success: false, error: "Could not check that booth. Try again." };
  }
  if (!booth) return { success: false, error: NOT_AVAILABLE };

  const found = await readTestPrinter(service, user.id, locationId, kind);
  if (!found.ok) return { success: false, error: found.error };
  const refused = await testCooldownRefusal(
    service,
    { vendorId: user.id, locationId, sourceKit: BENCH_SOURCE_KIT },
    kind,
  );
  if (refused) return { success: false, error: refused.error };

  const send = {
    service,
    vendorId: user.id,
    locationId,
    sourceKit: BENCH_SOURCE_KIT,
    printer: found.printer,
  };
  return runAdminAction(
    "printkit.test_print.send",
    { targetId: locationId, detail: { kind, printerId: found.printer.id } },
    async () => {
      const sent =
        kind === "label"
          ? await sendTestLabelJob(send)
          : await sendTestReceiptJobs(send);
      return sent.ok
        ? { success: true }
        : { success: false, error: sent.error };
    },
  );
}
