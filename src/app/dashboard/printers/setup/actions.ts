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
import { catalogName, getCatalogEntry } from "@/lib/printer-catalog";
import {
  catalogAllowed,
  readBoothPrinter,
  serialHeld,
  unpairPrinter,
  type BoothPrinter,
} from "@/lib/replace-printer";
import {
  DIFFERENT_PRINTER_ERROR,
  NOT_SAVED_ERROR,
  PRINTER_CHANGED_ERROR,
  REPLACE_FAILED_ERROR,
} from "@/lib/printer-replace-copy";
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

export type SetupResult<T> =
  | ({ ok: true } & T)
  /** `removed`: the old printer is gone although the new one was not saved. */
  | { ok: false; error: string; removed?: true };

const replaceSchema = uuidSchema.optional();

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

type Slot =
  /** The booth's printer is already this model. */
  | { keep: PrinterRow }
  /** A row has to be made, after `old` is taken off the booth if there is one. */
  | { keep: null; old: BoothPrinter | null };

/**
 * One printer per booth, and the model decides its connector, so a different
 * printer is only replaced when the vendor confirmed that very one. Changes
 * nothing, so every check that can refuse runs before anything is deleted.
 */
async function checkSlot(
  locationId: string,
  catalogId: string,
  vendorId: string,
  replaceId: string | undefined,
): Promise<Slot | { error: string }> {
  if (!catalogAllowed(catalogId)) return { error: DIFFERENT_PRINTER_ERROR };
  if (replaceId) {
    const current = await readBoothPrinter(vendorId, locationId);
    if (!current) return { error: REPLACE_FAILED_ERROR };
    if (current.printer?.id !== replaceId) {
      return { error: PRINTER_CHANGED_ERROR };
    }
    if (current.printer.catalog_id !== catalogId) {
      return { keep: null, old: current.printer };
    }
  }
  const existing = await getPrinterByLocation(locationId);
  if (!existing) return { keep: null, old: null };
  return existing.catalog_id === catalogId
    ? { keep: existing }
    : { error: DIFFERENT_PRINTER_ERROR };
}

async function fillSlot(
  slot: Slot,
  {
    locationId,
    catalogId,
    vendorId,
    newDeviceRef = null,
  }: {
    locationId: string;
    catalogId: string;
    vendorId: string;
    newDeviceRef?: string | null;
  },
): Promise<
  | { ok: true; printer: PrinterRow; created: boolean; replaced: boolean }
  /** `lostRace`: another request took the old printer off first. */
  | { ok: false; error: string; removed?: true; lostRace?: true }
> {
  if (slot.keep) {
    return { ok: true, printer: slot.keep, created: false, replaced: false };
  }
  const { old } = slot;
  if (old) {
    const outcome = await unpairPrinter({
      vendorId,
      locationId,
      printer: old,
      replacement: { deviceRef: newDeviceRef },
    });
    if (outcome === "gone") {
      return { ok: false, error: PRINTER_CHANGED_ERROR, lostRace: true };
    }
    if (outcome === "failed") {
      return { ok: false, error: REPLACE_FAILED_ERROR };
    }
  }
  const printer = await createPrinter({ vendorId, locationId, catalogId });
  if (!printer) {
    return old
      ? { ok: false, error: NOT_SAVED_ERROR, removed: true }
      : { ok: false, error: DIFFERENT_PRINTER_ERROR };
  }
  return { ok: true, printer, created: true, replaced: !!old };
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
 * Cloud printers authenticate by the URL alone, so the vendor sees it once
 * here and pastes it into the printer's own settings page. Asking again
 * mints a new URL and retires the old one.
 */
export async function createPrinterUrl(
  locationInput: string,
  catalogInput: string,
  replaceInput?: string,
): Promise<SetupResult<{ url: string }>> {
  const ref = refSchema.safeParse({
    locationId: locationInput,
    catalogId: catalogInput,
  });
  const replace = replaceSchema.safeParse(replaceInput);
  if (!ref.success || !replace.success) {
    return { ok: false, error: INVALID_INPUT };
  }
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
  const slot = await checkSlot(locationId, catalogId, user.id, replace.data);
  if ("error" in slot) return { ok: false, error: slot.error };

  // Checked before anything changes, so a misconfigured deploy neither costs
  // the vendor their old printer nor leaves an orphan credential behind.
  const base = publicSiteUrl();
  if (!base) {
    console.error("printer setup: PRINTKIT_PUBLIC_URL is not set");
    return { ok: false, error: SETUP_FAILED };
  }

  const filled = await fillSlot(slot, {
    locationId,
    catalogId,
    vendorId: user.id,
  });
  if (!filled.ok) return filled;
  const { printer, replaced } = filled;
  const failed = async (): Promise<SetupResult<{ url: string }>> => {
    if (!replaced) return { ok: false, error: SETUP_FAILED };
    await discardPrinter(printer.id, user.id);
    return { ok: false, error: NOT_SAVED_ERROR, removed: true };
  };

  const token = await mintDeviceCredential(printer.id, "cloudprnt_url_token");
  if (!token) return failed();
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
    return failed();
  }
  return { ok: true, url: `${base}/api/cloudprnt/${token}` };
}

type MakerDriver = NonNullable<ReturnType<typeof getVendorCloudDriver>>;

function makerRefused(
  refusal: { error: string; rejected?: boolean },
  key: string,
): { ok: false; error: string } {
  // The maker's reason can quote the line it was sent, KEY included.
  console.error(
    "registerBrandCloudPrinter: maker refused",
    refusal.error.replaceAll(key, "[key]"),
  );
  return {
    ok: false,
    error: refusal.rejected ? FEIE_REFUSED : FEIE_NO_ANSWER,
  };
}

async function releaseSerial(
  driver: MakerDriver,
  deviceRef: string,
): Promise<void> {
  if (!(await serialHeld(deviceRef))) {
    await driver.unregisterPrinter(deviceRef);
  }
}

/**
 * Rolls back a serial claimed before the old printer could not be replaced.
 * The winner of a race may be about to save that same serial, so the loser
 * leaves it: a leftover registration is harmless.
 */
async function releaseClaim(
  driver: MakerDriver,
  claim: { deviceRef: string } | null,
  lostRace: boolean | undefined,
): Promise<void> {
  if (claim && !lostRace) await releaseSerial(driver, claim.deviceRef);
}

/**
 * After another unit of the same model is saved, frees the serial that left
 * the booth. Best effort, as the new printer is already set up.
 */
async function releaseSwappedSerial(
  driver: MakerDriver,
  slot: Slot,
  newRef: string,
): Promise<void> {
  const oldRef = slot.keep?.device_ref;
  if (!oldRef || oldRef === newRef) return;
  try {
    await releaseSerial(driver, oldRef);
  } catch (err) {
    console.error("registerBrandCloudPrinter: old serial kept", err);
  }
}

/**
 * Claims the serial with the maker and saves it on the booth's row. A
 * replacement claims it first, so a refusal leaves the old printer where it is.
 */
async function addMakerPrinter(
  slot: Slot,
  driver: MakerDriver,
  {
    locationId,
    catalogId,
    vendorId,
    modelName,
    sn,
    key,
  }: {
    locationId: string;
    catalogId: string;
    vendorId: string;
    modelName: string;
    sn: string;
    key: string;
  },
): Promise<SetupResult<{ state: string }>> {
  const register = (name: string) => driver.registerPrinter({ sn, key, name });
  const early = !slot.keep && slot.old ? await register(modelName) : null;
  if (early && !early.ok) return makerRefused(early, key);

  const filled = await fillSlot(slot, {
    locationId,
    catalogId,
    vendorId,
    newDeviceRef: early?.deviceRef,
  });
  if (!filled.ok) {
    await releaseClaim(driver, early, filled.lostRace);
    return filled;
  }
  const { printer, created, replaced } = filled;

  const registered = early ?? (await register(printer.display_name));
  if (!registered.ok) {
    if (created) await discardPrinter(printer.id, vendorId);
    return makerRefused(registered, key);
  }

  const service = await createServiceClient();
  const { error } = await service
    .from("printers")
    .update({ device_ref: registered.deviceRef })
    .eq("id", printer.id);

  if (error) {
    console.error("registerBrandCloudPrinter: save failed", error.message);
    await releaseSerial(driver, registered.deviceRef);
    if (created) await discardPrinter(printer.id, vendorId);
    return replaced
      ? { ok: false, error: NOT_SAVED_ERROR, removed: true }
      : { ok: false, error: SETUP_FAILED };
  }

  await releaseSwappedSerial(driver, slot, registered.deviceRef);

  const state = await driver.queryPrinter(registered.deviceRef);
  return { ok: true, state };
}

/**
 * The vendor reads the SN and KEY off the printer. The KEY proves they hold
 * the device; it is sent to the maker once and never stored here.
 */
export async function registerBrandCloudPrinter(
  locationInput: string,
  catalogInput: string,
  credentials: { sn: string; key: string },
  replaceInput?: string,
): Promise<SetupResult<{ state: string }>> {
  const ref = refSchema.extend(cloudPrinterCredentialsSchema.shape).safeParse({
    locationId: locationInput,
    catalogId: catalogInput,
    sn: credentials.sn,
    key: credentials.key,
  });
  const replace = replaceSchema.safeParse(replaceInput);
  if (!ref.success || !replace.success) {
    return { ok: false, error: INVALID_INPUT };
  }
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

  const slot = await checkSlot(locationId, catalogId, user.id, replace.data);
  if ("error" in slot) return { ok: false, error: slot.error };

  return addMakerPrinter(slot, driver, {
    locationId,
    catalogId,
    vendorId: user.id,
    modelName: catalogName(entry),
    sn,
    key,
  });
}

/**
 * A Raspberry Pi cannot hold a vendor session, so it pairs with a code the
 * vendor reads off this screen. Single use, ten minutes.
 */
export async function createBridgePairingCode(
  locationInput: string,
  replaceInput?: string,
): Promise<SetupResult<{ code: string }>> {
  const parsedLocation = uuidSchema.safeParse(locationInput);
  const replace = replaceSchema.safeParse(replaceInput);
  if (!parsedLocation.success || !replace.success) {
    return { ok: false, error: INVALID_INPUT };
  }
  const locationId = parsedLocation.data;
  const { user } = await getVendorSession();
  if (!(await ownedLocation(locationId, user.id))) {
    return {
      ok: false,
      error:
        "That booth is not on your account. Choose one from the Printers page.",
    };
  }

  const slot = await checkSlot(locationId, "niimbot-b1", user.id, replace.data);
  if ("error" in slot) return { ok: false, error: slot.error };
  const filled = await fillSlot(slot, {
    locationId,
    catalogId: "niimbot-b1",
    vendorId: user.id,
  });
  if (!filled.ok) return filled;
  const { printer, replaced } = filled;

  const code = await createPairingCode(printer.id);
  if (!code) {
    if (replaced) {
      await discardPrinter(printer.id, user.id);
      return { ok: false, error: NOT_SAVED_ERROR, removed: true };
    }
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
