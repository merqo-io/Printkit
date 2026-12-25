"use server";
import { getVendorSession } from "@/lib/vendor-session";
import {
  createPrinter,
  getPrinterByLocation,
  printerState,
  type PrinterRow,
} from "@/lib/printers";
import { mintDeviceCredential } from "@/lib/device-credentials";
import { createPairingCode, formatPairingCode } from "@/lib/bridge-pairing";
import { getCatalogEntry } from "@/lib/printer-catalog";
import { getVendorCloudDriver } from "@/lib/connectors/vendor-cloud/drivers";
// eslint-disable-next-line no-restricted-imports -- RLS has no client policy for this write; the caller is verified first
import { createServiceClient } from "@/lib/supabase/server";
import { publicSiteUrl } from "@/lib/site-url";
import { z } from "zod";
import { SETUP_FAILED } from "./messages";
import {
  catalogIdSchema,
  cloudPrinterCredentialsSchema,
  uuidSchema,
} from "@/lib/schemas";

const INVALID_INPUT = "Check the details and try again.";
const FEIE_REFUSED =
  "Feie did not accept that serial number and key. Check both on the sticker, then try again.";
const FEIE_NO_ANSWER = "Could not reach Feie. Try again in a moment.";

const refSchema = z.object({
  locationId: uuidSchema,
  catalogId: catalogIdSchema,
});

export type SetupResult<T> = ({ ok: true } & T) | { ok: false; error: string };

async function ownedLocation(
  locationId: string,
  vendorId: string,
): Promise<boolean> {
  const service = await createServiceClient();
  const { data } = await service
    .from("print_locations")
    .select("id")
    .eq("id", locationId)
    .eq("vendor_id", vendorId)
    .maybeSingle();
  return data !== null;
}

/**
 * One printer per booth, and the model decides its connector, so a booth
 * that already has a different printer has to be cleared first rather than
 * silently re-pointed.
 */
async function printerFor(
  locationId: string,
  catalogId: string,
  vendorId: string,
): Promise<{ printer: PrinterRow; created: boolean } | null> {
  const entry = getCatalogEntry(catalogId);
  // The picker hides dev-only models everywhere and untested ones in
  // production; this stops a hand-made catalog id from skipping it.
  if (
    !entry ||
    entry.devOnly ||
    (process.env.VERCEL_ENV === "production" && !entry.hardwareVerified)
  )
    return null;
  const existing = await getPrinterByLocation(locationId);
  if (existing) {
    return existing.catalog_id === catalogId
      ? { printer: existing, created: false }
      : null;
  }
  const printer = await createPrinter({ vendorId, locationId, catalogId });
  return printer ? { printer, created: true } : null;
}

/** Undoes a row made by a setup call that then failed. */
async function discardPrinter(
  printerId: string,
  vendorId: string,
): Promise<void> {
  const service = await createServiceClient();
  const { error } = await service
    .from("printers")
    .delete()
    .eq("id", printerId)
    .eq("vendor_id", vendorId)
    // Another tab may have finished setting this row up in the meantime.
    .is("device_ref", null);
  if (error) console.error("discardPrinter failed", error.message);
}

/**
 * Whether any vendor's printer row carries this serial. A failed lookup counts
 * as held: unregistering a serial in use would cut off a working printer.
 */
async function serialHeld(deviceRef: string): Promise<boolean> {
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

/**
 * Cloud printers authenticate by the URL alone, so the vendor sees it once
 * here and pastes it into the printer's own settings page. Asking again
 * mints a new URL and retires the old one.
 */
export async function createPrinterUrl(
  locationInput: string,
  catalogInput: string,
): Promise<SetupResult<{ url: string }>> {
  const ref = refSchema.safeParse({
    locationId: locationInput,
    catalogId: catalogInput,
  });
  if (!ref.success) return { ok: false, error: INVALID_INPUT };
  const { locationId, catalogId } = ref.data;
  const { user } = await getVendorSession();
  if (!(await ownedLocation(locationId, user.id))) {
    return {
      ok: false,
      error:
        "That booth is not on your account. Choose one from the Printers page.",
    };
  }

  if (getCatalogEntry(catalogId)?.connector !== "cloud_poll") {
    return {
      ok: false,
      error:
        "That printer does not use an address. Choose its setup from the Printers page.",
    };
  }
  const printer = (await printerFor(locationId, catalogId, user.id))?.printer;
  if (!printer) {
    return {
      ok: false,
      error:
        "That booth already has a different printer. Go to Printers and press Change printer.",
    };
  }

  // Checked before minting, so a misconfigured deploy leaves no orphan
  // credential behind.
  const base = publicSiteUrl();
  if (!base) {
    console.error("printer setup: PRINTKIT_PUBLIC_URL is not set");
    return { ok: false, error: SETUP_FAILED };
  }

  const token = await mintDeviceCredential(printer.id, "cloudprnt_url_token");
  if (!token) {
    return { ok: false, error: SETUP_FAILED };
  }
  // A new address is how a replacement printer is connected, so the binding to
  // the old hardware goes, and with it the old hardware's last check-in, which
  // would otherwise read as this address being connected. After the mint: the
  // old token can no longer rebind.
  const service = await createServiceClient();
  const { error } = await service
    .from("printers")
    .update({ device_ref: null, last_seen_at: null })
    .eq("id", printer.id);
  if (error) {
    console.error("createPrinterUrl: unbind failed", error.message);
    return { ok: false, error: SETUP_FAILED };
  }
  return { ok: true, url: `${base}/api/cloudprnt/${token}` };
}

/**
 * The vendor reads the SN and KEY off the printer. The KEY proves they hold
 * the device; it is sent to the maker once and never stored here.
 */
export async function registerBrandCloudPrinter(
  locationInput: string,
  catalogInput: string,
  snInput: string,
  keyInput: string,
): Promise<SetupResult<{ state: string }>> {
  const ref = refSchema.extend(cloudPrinterCredentialsSchema.shape).safeParse({
    locationId: locationInput,
    catalogId: catalogInput,
    sn: snInput,
    key: keyInput,
  });
  if (!ref.success) return { ok: false, error: INVALID_INPUT };
  const { locationId, catalogId, sn, key } = ref.data;
  const { user } = await getVendorSession();
  if (!(await ownedLocation(locationId, user.id))) {
    return {
      ok: false,
      error:
        "That booth is not on your account. Choose one from the Printers page.",
    };
  }

  const entry = getCatalogEntry(catalogId);
  const driver = entry ? getVendorCloudDriver(entry.driver) : null;
  if (!entry || !driver) {
    return {
      ok: false,
      error: "That printer is not supported yet. Choose another model.",
    };
  }

  const found = await printerFor(locationId, catalogId, user.id);
  if (!found) {
    return {
      ok: false,
      error:
        "That booth already has a different printer. Go to Printers and press Change printer.",
    };
  }
  const { printer, created } = found;

  const registered = await driver.registerPrinter({
    sn,
    key,
    name: printer.display_name,
  });
  if (!registered.ok) {
    // The maker's reason can quote the line it was sent, KEY included.
    console.error(
      "registerBrandCloudPrinter: maker refused",
      registered.error.replaceAll(key, "[key]"),
    );
    if (created) await discardPrinter(printer.id, user.id);
    return {
      ok: false,
      error: registered.rejected ? FEIE_REFUSED : FEIE_NO_ANSWER,
    };
  }

  const service = await createServiceClient();
  const { error } = await service
    .from("printers")
    .update({ device_ref: registered.deviceRef })
    .eq("id", printer.id);

  if (error) {
    console.error("registerBrandCloudPrinter: save failed", error.message);
    if (!(await serialHeld(registered.deviceRef))) {
      await driver.unregisterPrinter(registered.deviceRef);
    }
    if (created) await discardPrinter(printer.id, user.id);
    return { ok: false, error: SETUP_FAILED };
  }

  const state = await driver.queryPrinter(registered.deviceRef);
  return { ok: true, state };
}

/**
 * A Raspberry Pi cannot hold a vendor session, so it pairs with a code the
 * vendor reads off this screen. Single use, ten minutes.
 */
export async function createBridgePairingCode(
  locationInput: string,
): Promise<SetupResult<{ code: string }>> {
  const parsedLocation = uuidSchema.safeParse(locationInput);
  if (!parsedLocation.success) return { ok: false, error: INVALID_INPUT };
  const locationId = parsedLocation.data;
  const { user } = await getVendorSession();
  if (!(await ownedLocation(locationId, user.id))) {
    return {
      ok: false,
      error:
        "That booth is not on your account. Choose one from the Printers page.",
    };
  }

  const printer = (await printerFor(locationId, "niimbot-b1", user.id))
    ?.printer;
  if (!printer) {
    return {
      ok: false,
      error:
        "That booth already has a different printer. Go to Printers and press Change printer.",
    };
  }

  const code = await createPairingCode(printer.id);
  if (!code) {
    return {
      ok: false,
      error: "Could not create a pairing code. Try again in a moment.",
    };
  }
  return { ok: true, code: formatPairingCode(code) };
}

/**
 * Polled by the setup screens while they wait for a printer to say hello,
 * so a vendor watching the page sees it connect without refreshing.
 */
export async function readPrinterState(
  locationInput: string,
): Promise<"online" | "offline" | "not_set_up"> {
  const parsedLocation = uuidSchema.safeParse(locationInput);
  if (!parsedLocation.success) return "not_set_up";
  const locationId = parsedLocation.data;
  const { user } = await getVendorSession();
  if (!(await ownedLocation(locationId, user.id))) return "not_set_up";

  const printer = await getPrinterByLocation(locationId);
  if (!printer) return "not_set_up";
  return printerState(printer.last_seen_at, new Date(), printer.catalog_id);
}
