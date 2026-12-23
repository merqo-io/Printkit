"use server";
import { z } from "zod";
import { printAttemptSchema } from "@/lib/print-attempt";
import { getVendorSession } from "@/lib/vendor-session";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { claimJob, sweepLocation } from "@/lib/job-dispatch";
import {
  createPrinter,
  getPrinterByLocation,
  touchPrinterSeen,
} from "@/lib/printers";
// eslint-disable-next-line no-restricted-imports -- RLS has no client policy for this write; the caller is verified first
import { createServiceClient } from "@/lib/supabase/server";
import type { ActionResult } from "@merqo/ui/kit-api";
import type { Json } from "@/lib/types";

/**
 * Only a job's own vendor may report its outcome — same ownership check as
 * reprintJob in history/actions.ts (session-scoped read + explicit
 * vendor_id filter backing print_jobs' RLS), so an arbitrary jobId can't be
 * flipped to printed/failed (and fire a false qkit status callback) by a
 * caller who doesn't own it. Delegates the actual write to
 * updatePrintJobStatus — see Plan 4's Global Constraints on why nothing
 * else writes print_jobs.status.
 */
export async function reportPrintResult(
  jobId: string,
  result: "printed" | "failed",
  sentAt: string,
): Promise<ActionResult> {
  const parsedResult = z.enum(["printed", "failed"]).safeParse(result);
  if (!parsedResult.success)
    return { success: false, error: "Invalid print result" };
  const parsedAttempt = printAttemptSchema.safeParse(sentAt);
  if (!parsedAttempt.success)
    return { success: false, error: "Invalid print attempt" };
  const { supabase, user } = await getVendorSession();

  const { data: job } = await supabase
    .from("print_jobs")
    .select("id, status, sent_at")
    .eq("id", jobId)
    .eq("vendor_id", user.id)
    .eq("sent_at", parsedAttempt.data)
    .maybeSingle();

  if (!job) return { success: false, error: "Print job not found" };

  if (job.status === parsedResult.data) return { success: true };
  if (job.status !== "sent")
    return { success: false, error: "Print job is not awaiting a result" };
  const outcome = await updatePrintJobStatus(
    jobId,
    parsedResult.data,
    // A failed report always carries a reason so history never shows a blank one.
    parsedResult.data === "failed" ? "driver_error" : undefined,
    {
      expectedStatus: "sent",
      sentAt: parsedAttempt.data,
    },
  );
  return outcome.ok
    ? { success: true }
    : { success: false, error: outcome.error };
}

/**
 * admin_audit trail for bridge-side events that aren't a print_jobs write
 * (printer paired, bridge disconnected) — mirrors reprintJob's admin_audit
 * insert shape in history/actions.ts. The acting vendor is the audit actor
 * (admin_audit's own RLS restricts reads to admins, so writing needs the
 * service-role client, same as reprintJob's insert).
 */
export async function logBridgeEvent(
  action: string,
  detail?: Record<string, unknown>,
): Promise<ActionResult> {
  const parsedAction = z
    .enum(["printer_paired", "bridge_disconnected"])
    .safeParse(action);
  if (!parsedAction.success)
    return { success: false, error: "Invalid bridge event" };
  const { user } = await getVendorSession();
  const service = await createServiceClient();

  const { error } = await service.from("admin_audit").insert({
    admin_id: user.id,
    action,
    target_id: null,
    detail: (detail ?? null) as unknown as Json,
  });

  if (error) {
    console.error("logBridgeEvent: admin_audit insert failed", error.message);
    return { success: false, error: "Could not log event." };
  }

  return { success: true };
}

/**
 * Verifies a location belongs to the caller. Bridge actions take a location
 * id from the browser, so each one re-derives ownership rather than
 * trusting it. null means the lookup failed, which is not a "no".
 */
async function ownedLocation(
  locationId: string,
  vendorId: string,
): Promise<boolean | null> {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("print_locations")
    .select("id")
    .eq("id", locationId)
    .eq("vendor_id", vendorId)
    .maybeSingle();

  if (error) {
    console.error("bridge: booth lookup failed", error.message);
    return null;
  }
  return data !== null;
}

/** Whether the booth still uses a Bluetooth B1; null when that cannot be read. */
async function usesBridgePrinter(locationId: string): Promise<boolean | null> {
  const isBridgeB1 = (row: { connector: string; catalog_id: string }) =>
    row.connector === "bridge" && row.catalog_id === "niimbot-b1";
  const printer = await getPrinterByLocation(locationId);
  if (printer) return isBridgeB1(printer);

  // getPrinterByLocation also answers null for a failed read, which must not
  // disconnect a bridge, so only a clean empty result counts as "gone".
  const service = await createServiceClient();
  const { data, error } = await service
    .from("printers")
    .select("connector, catalog_id")
    .eq("location_id", locationId)
    .maybeSingle();

  if (error) {
    console.error("bridge: printer lookup failed", error.message);
    return null;
  }
  return data !== null && isBridgeB1(data);
}

export type ClaimBridgeJobResult =
  | { ok: true; jobId: string; sentAt: string }
  /** "refused": this booth's Bluetooth printer is gone, so the tab must stop. */
  | { ok: false; reason: "empty" | "refused" | "unavailable" };

/**
 * A realtime event only says a job exists; this is what decides the bridge
 * may print it. Claiming moves the job to `sent`, so a second bridge (or a
 * second event for the same job) gets nothing back and prints nothing.
 */
export async function claimBridgeJob(
  locationId: string,
  jobId?: string,
): Promise<ClaimBridgeJobResult> {
  const { user } = await getVendorSession();
  const owned = await ownedLocation(locationId, user.id);
  const allowed = owned && (await usesBridgePrinter(locationId));
  if (owned === null || allowed === null)
    return { ok: false, reason: "unavailable" };
  if (!allowed) return { ok: false, reason: "refused" };

  const claimed = await claimJob(locationId, jobId);
  return claimed?.sent_at
    ? { ok: true, jobId: claimed.id, sentAt: claimed.sent_at }
    : { ok: false, reason: "empty" };
}

/**
 * The bridge's health signal, replacing the old realtime presence channel
 * so every connector reports liveness the same way. Also runs the
 * location's lazy sweep, since a bridge beating is the one moment printkit
 * knows someone is watching this booth.
 */
export async function bridgeHeartbeat(
  locationId: string,
  printerPaired: boolean,
): Promise<void> {
  const { user } = await getVendorSession();
  if (!(await ownedLocation(locationId, user.id))) return;

  await sweepLocation(locationId);
  // Only a paired printer can print, so only then is it reachable.
  if (z.boolean().parse(printerPaired) !== true) return;
  const printer = await getPrinterByLocation(locationId);
  if (printer?.catalog_id === "niimbot-b1" && printer.connector === "bridge")
    await touchPrinterSeen(printer);
}

/**
 * Gives a Bluetooth booth its printer row the first time a vendor pairs,
 * so it carries the same connector, driver and health signal as every other
 * printer instead of being a special case.
 */
export async function ensureBridgePrinter(
  locationId: string,
): Promise<ActionResult> {
  const { user } = await getVendorSession();
  if (!(await ownedLocation(locationId, user.id)))
    return { success: false, error: "Booth not found." };

  const existing = await getPrinterByLocation(locationId);
  if (existing) {
    if (existing.catalog_id === "niimbot-b1" && existing.connector === "bridge")
      return { success: true };
    return {
      success: false,
      error:
        "This booth has another printer configured. Change its printer before pairing a B1.",
    };
  }

  const created = await createPrinter({
    vendorId: user.id,
    locationId,
    catalogId: "niimbot-b1",
  });
  return created
    ? { success: true }
    : {
        success: false,
        error: "Could not register this printer. Please try again.",
      };
}
