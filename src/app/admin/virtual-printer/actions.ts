"use server";
import { requireAdmin } from "@/lib/admin/access";
import { writeAudit } from "@/lib/admin/audit";
import { createPrinter, getPrinterByLocation } from "@/lib/printers";
import { mintDeviceCredential } from "@/lib/device-credentials";
// eslint-disable-next-line no-restricted-imports -- RLS has no client policy for this write; the caller is verified first
import { createServiceClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/schemas";

export type StartVirtualPrinterResult =
  { ok: true; token: string; printerId: string } | { ok: false; error: string };

// Vendors see this name, so it must not read as a test fixture.
const PRINTER_NAME = "Label printer";
const OLD_PRINTER_NAME = "Virtual printer";

/**
 * Attaches a virtual printer to one of the admin's own booths and hands back
 * its device token. Never another vendor's booth: it claims that booth's real
 * labels.
 */
export async function startVirtualPrinter(
  locationInput: string,
): Promise<StartVirtualPrinterResult> {
  const { user } = await requireAdmin();
  const parsedLocation = uuidSchema.safeParse(locationInput);
  if (!parsedLocation.success) return { ok: false, error: "Unknown booth." };
  const locationId = parsedLocation.data;

  const service = await createServiceClient();
  const { data: location, error } = await service
    .from("print_locations")
    .select("id")
    .eq("id", locationId)
    .eq("vendor_id", user.id)
    .eq("active", true)
    .maybeSingle();

  if (error) {
    console.error("virtual printer booth read failed", error.message);
    return { ok: false, error: "Could not check that booth. Try again." };
  }
  if (!location) {
    return {
      ok: false,
      error: "That booth is not an active booth on your account.",
    };
  }

  const existing = await getPrinterByLocation(locationId);
  if (existing && existing.catalog_id !== "virtual") {
    return {
      ok: false,
      error: "That booth already has a real printer set up.",
    };
  }

  const logged = await writeAudit({
    adminId: user.id,
    action: "virtual_printer_started",
    targetId: locationId,
    detail: { printerId: existing?.id ?? null },
  });
  if (!logged) {
    return {
      ok: false,
      error: "Could not record this in the activity log. Try again.",
    };
  }

  if (existing?.display_name === OLD_PRINTER_NAME) {
    const { error: renameError } = await service
      .from("printers")
      .update({ display_name: PRINTER_NAME })
      .eq("id", existing.id);
    if (renameError) {
      console.error("virtual printer rename failed", renameError.message);
    }
  }

  const printer =
    existing ??
    (await createPrinter({
      vendorId: user.id,
      locationId,
      catalogId: "virtual",
      displayName: PRINTER_NAME,
    }));

  if (!printer) {
    return { ok: false, error: "Could not create the virtual printer." };
  }

  const token = await mintDeviceCredential(printer.id, "cloudprnt_url_token");
  if (!token) {
    return { ok: false, error: "Could not create the printer's token." };
  }

  return { ok: true, token, printerId: printer.id };
}
