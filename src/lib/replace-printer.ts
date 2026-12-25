import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import { getVendorCloudDriver } from "@/lib/connectors/vendor-cloud/drivers";
import { getCatalogEntry } from "@/lib/printer-catalog";
import type { PrinterRow } from "@/lib/printers";

export type BoothPrinter = Pick<
  PrinterRow,
  "id" | "connector" | "catalog_id" | "driver" | "device_ref"
>;

// The picker hides dev-only models everywhere and untested ones in production;
// this stops a hand-made catalog id from skipping it.
export function catalogAllowed(catalogId: string): boolean {
  const entry = getCatalogEntry(catalogId);
  return (
    !!entry &&
    !entry.devOnly &&
    (process.env.VERCEL_ENV !== "production" || entry.hardwareVerified)
  );
}

/**
 * Scoped by vendor as well as location, so a forged location id finds nothing.
 * `null` is a failed read, which says nothing about whether a printer is there.
 */
export async function readBoothPrinter(
  vendorId: string,
  locationId: string,
): Promise<{ printer: BoothPrinter | null } | null> {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("printers")
    .select("id, connector, catalog_id, driver, device_ref")
    .eq("location_id", locationId)
    .eq("vendor_id", vendorId)
    .maybeSingle();
  if (error) {
    console.error("readBoothPrinter failed", error.message);
    return null;
  }
  return { printer: data };
}

function revalidatePrinters(): void {
  revalidatePath("/dashboard/printers");
  revalidatePath("/dashboard");
}

/**
 * Whether any vendor's printer row carries this serial. A failed lookup counts
 * as held: unregistering a serial in use would cut off a working printer.
 */
export async function serialHeld(deviceRef: string): Promise<boolean> {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("printers")
    .select("id")
    .eq("device_ref", deviceRef)
    .limit(1);
  if (error) {
    console.error("serialHeld failed", error.message);
    return true;
  }
  return data.length > 0;
}

// Best effort: a maker outage must not leave the vendor stuck with a printer
// they asked to be rid of.
async function unregister(printer: BoothPrinter): Promise<void> {
  if (printer.connector !== "vendor_cloud" || !printer.device_ref) return;
  try {
    await getVendorCloudDriver(printer.driver)?.unregisterPrinter(
      printer.device_ref,
    );
  } catch (err) {
    console.error("unpairPrinter: unregister failed", err);
  }
}

// Run after the delete, so any row still holding the serial is another one.
async function serialFreed(
  old: BoothPrinter,
  newRef: string | null,
): Promise<boolean> {
  if (!old.device_ref || old.device_ref === newRef) return false;
  return !(await serialHeld(old.device_ref));
}

/**
 * Takes a printer off a booth: frees its serial in the maker's account, deletes
 * the row and records it. Device credentials and pairing codes go with the row
 * (on delete cascade); queued jobs are keyed to the booth, so they wait for the
 * next printer. "failed" means the row is still there; "gone" means another
 * request deleted it first, so there is nothing left to record.
 *
 * With `replacement`, the maker is only told after the delete succeeds, so a
 * failed replacement leaves the old printer working, and a serial the new
 * printer or another booth's row also uses stays registered.
 */
export async function unpairPrinter({
  vendorId,
  locationId,
  printer,
  replacement,
}: {
  vendorId: string;
  locationId: string;
  printer: BoothPrinter;
  replacement?: { deviceRef: string | null };
}): Promise<"removed" | "gone" | "failed"> {
  // Frees the serial number in the maker's account so it can be added again.
  if (!replacement) await unregister(printer);

  const service = await createServiceClient();
  const { data: deleted, error } = await service
    .from("printers")
    .delete()
    .eq("id", printer.id)
    .eq("vendor_id", vendorId)
    .select("id");
  if (error) {
    console.error("unpairPrinter: delete failed", error.message);
    return "failed";
  }
  if (deleted.length === 0) {
    revalidatePrinters();
    return "gone";
  }

  if (replacement && (await serialFreed(printer, replacement.deviceRef))) {
    await unregister(printer);
  }

  try {
    const { error: auditError } = await service.from("admin_audit").insert({
      admin_id: vendorId,
      action: "printer_removed",
      target_id: printer.id,
      detail: {
        location_id: locationId,
        connector: printer.connector,
        catalog_id: printer.catalog_id,
      },
    });
    if (auditError)
      console.error(
        "unpairPrinter: admin_audit insert failed",
        auditError.message,
      );
  } catch (err) {
    console.error("unpairPrinter: admin_audit insert rejected", err);
  }

  revalidatePrinters();
  return "removed";
}
