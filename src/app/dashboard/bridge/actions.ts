"use server";
import { z } from "zod";
import { uuidSchema } from "@/lib/schemas";
import { printAttemptSchema } from "@/lib/print-attempt";
import { getSignedInSession } from "@/lib/vendor-session";
import { rateLimit, RATE_WINDOW_SECONDS } from "@/lib/rate-limit";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { claimJob, sweepLocation } from "@/lib/job-dispatch";
import {
  createPrinter,
  getPrinterByLocation,
  touchPrinterSeen,
  type PrinterRow,
} from "@/lib/printers";
import {
  CHECK_FAILED_ERROR,
  NO_PRINTER_ERROR,
  OTHER_PRINTER_ERROR,
} from "./bridge-messages";
import {
  catalogAllowed,
  readBoothPrinter,
  unpairPrinter,
} from "@/lib/replace-printer";
import {
  NOT_SAVED_ERROR,
  PRINTER_CHANGED_ERROR,
  REPLACE_FAILED_ERROR,
} from "@/lib/printer-replace-copy";
// eslint-disable-next-line no-restricted-imports -- RLS has no client policy for this write; the caller is verified first
import { createServiceClient } from "@/lib/supabase/server";
import type { ActionResult } from "@merqo/ui/kit-api";

const SESSION_ERROR = "Could not confirm your sign-in.";
// Audit rows per user per minute; far above what pairing by hand produces.
const AUDIT_LIMIT = 30;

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
  const session = await getSignedInSession();
  if (session.status !== "ok") return { success: false, error: SESSION_ERROR };
  const { supabase, user } = session;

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
export async function logBridgeEvent(action: string): Promise<ActionResult> {
  const parsedAction = z
    .enum(["printer_paired", "bridge_disconnected"])
    .safeParse(action);
  if (!parsedAction.success)
    return { success: false, error: "Invalid bridge event" };
  const session = await getSignedInSession();
  if (session.status !== "ok") return { success: false, error: SESSION_ERROR };
  const { user } = session;
  const service = await createServiceClient();
  const allowed = await rateLimit(
    service,
    `bridge-log:${user.id}`,
    AUDIT_LIMIT,
    RATE_WINDOW_SECONDS,
  );
  if (!allowed) return { success: false, error: "Could not log event." };

  const { error } = await service.from("admin_audit").insert({
    admin_id: user.id,
    action: parsedAction.data,
    target_id: null,
    detail: null,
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

function isBridgeB1(row: { connector: string; catalog_id: string }): boolean {
  return row.connector === "bridge" && row.catalog_id === "niimbot-b1";
}

/**
 * The booth's printer as the bridge sees it: its row when it is a Bluetooth
 * B1, "other" or "missing" when it is not, and null when that cannot be read.
 */
async function bridgePrinter(
  locationId: string,
): Promise<PrinterRow | "other" | "missing" | null> {
  const printer = await getPrinterByLocation(locationId);
  if (printer) return isBridgeB1(printer) ? printer : "other";

  // getPrinterByLocation also answers null for a failed read, which must not
  // disconnect a bridge, so only a clean result counts as "gone".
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
  if (!data) return "missing";
  return isBridgeB1(data) ? null : "other";
}

export type ClaimBridgeJobResult =
  | { ok: true; jobId: string; sentAt: string }
  /**
   * "refused": this booth's Bluetooth printer is gone; "not-yours": another
   * account owns the booth. Either way the tab must stop.
   */
  | { ok: false; reason: "empty" | "refused" | "not-yours" | "unavailable" };

/**
 * A realtime event only says a job exists; this is what decides the bridge
 * may print it. Claiming moves the job to `sent`, so a second bridge (or a
 * second event for the same job) gets nothing back and prints nothing.
 */
export async function claimBridgeJob(
  locationId: string,
): Promise<ClaimBridgeJobResult> {
  const session = await getSignedInSession();
  // Signed out reads as unavailable: it says nothing about the booth or queue.
  if (session.status !== "ok") return { ok: false, reason: "unavailable" };
  const owned = await ownedLocation(locationId, session.user.id);
  if (owned === null) return { ok: false, reason: "unavailable" };
  if (!owned) return { ok: false, reason: "not-yours" };
  const printer = await bridgePrinter(locationId);
  if (printer === null) return { ok: false, reason: "unavailable" };
  if (typeof printer === "string") return { ok: false, reason: "refused" };

  const claimed = await claimJob(locationId);
  return claimed?.sent_at
    ? { ok: true, jobId: claimed.id, sentAt: claimed.sent_at }
    : { ok: false, reason: "empty" };
}

export type BridgeBeat = "ok" | "refused" | "not-yours" | "unavailable";

/**
 * The bridge's health signal, replacing the old realtime presence channel
 * so every connector reports liveness the same way. Also runs the
 * location's lazy sweep, since a bridge beating is the one moment printkit
 * knows someone is watching this booth. Its answer is how a tab that is not
 * claiming learns that its printer is gone.
 */
export async function bridgeHeartbeat(
  locationId: string,
  printerPaired: boolean,
): Promise<BridgeBeat> {
  const session = await getSignedInSession();
  if (session.status !== "ok") return "unavailable";
  const owned = await ownedLocation(locationId, session.user.id);
  if (owned === null) return "unavailable";
  if (!owned) return "not-yours";

  await sweepLocation(locationId);
  const printer = await bridgePrinter(locationId);
  if (printer === null) return "unavailable";
  if (typeof printer === "string") return "refused";
  // Only a paired printer can print, so only then is it reachable.
  if (z.boolean().parse(printerPaired)) await touchPrinterSeen(printer);
  return "ok";
}

const ensureOptionsSchema = z.object({
  createIfMissing: z.boolean().default(true),
  replacePrinterId: uuidSchema.optional(),
});

/**
 * Gives a Bluetooth booth its printer row the first time a vendor pairs,
 * so it carries the same connector, driver and health signal as every other
 * printer instead of being a special case. A reconnect passes
 * `createIfMissing: false`, so it cannot bring back a removed printer, and it
 * never replaces one. `replacePrinterId` is the other printer the vendor saw
 * and confirmed replacing.
 */
export async function ensureBridgePrinter(
  locationId: string,
  options?: { createIfMissing?: boolean; replacePrinterId?: string },
): Promise<ActionResult & { removed?: true }> {
  const { createIfMissing, replacePrinterId } = ensureOptionsSchema.parse(
    options ?? {},
  );
  const session = await getSignedInSession();
  if (session.status !== "ok")
    return { success: false, error: CHECK_FAILED_ERROR };
  const { user } = session;
  const owned = await ownedLocation(locationId, user.id);
  if (owned === false) return { success: false, error: "Booth not found." };
  if (owned && createIfMissing && replacePrinterId) {
    return replaceWithBridge(user.id, locationId, replacePrinterId);
  }
  const printer = owned ? await bridgePrinter(locationId) : null;
  if (printer === null) return { success: false, error: CHECK_FAILED_ERROR };
  if (printer === "other")
    return { success: false, error: OTHER_PRINTER_ERROR };
  if (printer !== "missing") return { success: true };
  if (!createIfMissing) return { success: false, error: NO_PRINTER_ERROR };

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

async function replaceWithBridge(
  vendorId: string,
  locationId: string,
  replacePrinterId: string,
): Promise<ActionResult & { removed?: true }> {
  if (!catalogAllowed("niimbot-b1")) {
    return { success: false, error: OTHER_PRINTER_ERROR };
  }
  const current = await readBoothPrinter(vendorId, locationId);
  if (!current) return { success: false, error: CHECK_FAILED_ERROR };
  const old = current.printer;
  if (old?.id !== replacePrinterId) {
    return { success: false, error: PRINTER_CHANGED_ERROR };
  }
  if (isBridgeB1(old)) return { success: true };
  const outcome = await unpairPrinter({
    vendorId,
    locationId,
    printer: old,
    replacement: { deviceRef: null },
  });
  if (outcome !== "removed") {
    return {
      success: false,
      error: outcome === "gone" ? PRINTER_CHANGED_ERROR : REPLACE_FAILED_ERROR,
    };
  }
  const created = await createPrinter({
    vendorId,
    locationId,
    catalogId: "niimbot-b1",
  });
  return created
    ? { success: true }
    : { success: false, error: NOT_SAVED_ERROR, removed: true };
}
