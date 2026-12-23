import { createServiceClient } from "@/lib/supabase/server";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { getPrinterByLocation, type PrinterRow } from "@/lib/printers";
import { listActiveLocations } from "@/lib/print-locations";
import {
  sendVendorCloudJob,
  reconcileVendorCloudJob,
} from "@/lib/connectors/vendor-cloud/service";
import {
  JOB_EXPIRY_MS,
  CONFIRM_TIMEOUT_MS,
  VENDOR_CLOUD_CONFIRM_TIMEOUT_MS,
} from "@/lib/job-expiry";
import { runAfterResponse } from "@/lib/after-response";
import { compareQueueOrder } from "@/lib/queue-order";
import type { Database, Json } from "@/lib/types";

export type ClaimedJob = Database["printkit"]["Tables"]["print_jobs"]["Row"];

const RECONCILE_AFTER_MS = 60_000;
const RECONCILE_LIMIT = 10;
// A sent job the maker was never asked about is still failed by this age.
const UNASKED_SENT_MAX_MS = 3_600_000;
// A queued vendor_cloud job this old has lost its dispatch.
const STRANDED_AFTER_MS = 60_000;
const STRANDED_LIMIT = 10;
// A send this recent means another sender is still working through the queue.
const ACTIVE_SENDER_MS = 30_000;

/**
 * The only path from 'queued' to 'sent'. The SQL function holds the row
 * lock and the update in one statement, so two devices polling at once can
 * never both claim the same job.
 */
export async function claimJob(
  locationId: string,
  jobId?: string,
): Promise<ClaimedJob | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.rpc("claim_job", {
    p_location_id: locationId,
    p_job_id: jobId ?? null,
  });

  if (error) {
    console.error("claimJob failed", error.message);
    return null;
  }
  const rows = (data ?? []) as ClaimedJob[];
  return rows[0] ?? null;
}

type SweepRow = {
  id: string;
  status: string;
  created_at: string;
  requeued_at: string | null;
  sent_at: string | null;
  driver_ref: string | null;
};

function confirmTimeoutFor(printer: PrinterRow | null): number {
  return printer?.connector === "vendor_cloud"
    ? VENDOR_CLOUD_CONFIRM_TIMEOUT_MS
    : CONFIRM_TIMEOUT_MS;
}

/**
 * A job nobody collected in time is failed rather than printed later: a
 * printer switched on the next morning must not print yesterday's labels.
 */
async function expireIfStale(
  row: SweepRow,
  now: number,
  locationId: string,
): Promise<void> {
  const since = new Date(row.requeued_at ?? row.created_at).getTime();
  if (now - since > JOB_EXPIRY_MS) {
    await updatePrintJobStatus(row.id, "failed", "expired", {
      locationId,
      expectedStatus: "queued",
      requeuedAt: row.requeued_at,
    });
  }
}

/** Whether the maker was asked, and if so whether it had a final answer. */
async function askMaker(
  row: SweepRow,
  printer: PrinterRow,
): Promise<"settled" | "pending" | "unasked"> {
  try {
    return (await reconcileVendorCloudJob(row, printer))
      ? "settled"
      : "pending";
  } catch (err) {
    console.error("sweepLocation: maker query failed", err);
    return "unasked";
  }
}

/**
 * Decides what became of a job already handed over. Returns whether it
 * spent one of the sweep's maker-query allowance.
 */
async function resolveSentJob(
  row: SweepRow,
  printer: PrinterRow | null,
  {
    now,
    budget,
    locationId,
  }: { now: number; budget: number; locationId: string },
): Promise<boolean> {
  if (!row.sent_at) return false;
  const age = now - new Date(row.sent_at).getTime();
  const makerKnows =
    printer?.connector === "vendor_cloud" && row.driver_ref !== null;
  const ask = makerKnows && budget > 0 && age > RECONCILE_AFTER_MS;

  const answer = ask && printer ? await askMaker(row, printer) : "unasked";
  if (answer === "settled") return true;

  // The maker may have printed a job nobody has asked it about yet.
  const limit =
    makerKnows && answer === "unasked"
      ? UNASKED_SENT_MAX_MS
      : confirmTimeoutFor(printer);
  if (age > limit) {
    await updatePrintJobStatus(
      row.id,
      "failed",
      printer?.connector === "vendor_cloud"
        ? "driver_error"
        : "device_reported_error",
      { locationId, expectedStatus: "sent", sentAt: row.sent_at },
    );
  }
  return ask;
}

async function readSweepRows(locationId: string): Promise<SweepRow[] | null> {
  const supabase = await createServiceClient();
  const rows: SweepRow[] = [];
  let cursor: string | null = null;
  while (true) {
    let query = supabase
      .from("print_jobs")
      .select("id, status, created_at, requeued_at, sent_at, driver_ref")
      .eq("location_id", locationId)
      .in("status", ["queued", "sent"]);
    if (cursor) query = query.gt("id", cursor);
    const { data, error } = await query
      .order("id", { ascending: true })
      .limit(500);
    if (error) {
      console.error("sweepLocation failed", error.message);
      return null;
    }
    const batch = (data ?? []) as SweepRow[];
    if (!batch.length) break;
    const next = batch[batch.length - 1].id;
    if (cursor && next <= cursor) {
      console.error("sweepLocation cursor did not advance");
      return null;
    }
    rows.push(...batch);
    cursor = next;
  }
  return rows;
}

function strandedRows(rows: SweepRow[], now: number): SweepRow[] {
  const senderActive = rows.some(
    (r) =>
      r.status === "sent" &&
      r.sent_at !== null &&
      now - new Date(r.sent_at).getTime() < ACTIVE_SENDER_MS,
  );
  if (senderActive) return [];
  return rows
    .filter((r) => {
      if (r.status !== "queued") return false;
      const age = now - new Date(r.requeued_at ?? r.created_at).getTime();
      return age > STRANDED_AFTER_MS && age <= JOB_EXPIRY_MS;
    })
    .sort(compareQueueOrder)
    .slice(0, STRANDED_LIMIT);
}

async function claimAndSend(
  locationId: string,
  jobId: string,
  printer: PrinterRow,
): Promise<void> {
  const claimed = await claimJob(locationId, jobId);
  if (!claimed) return;

  await sendVendorCloudJob(
    {
      id: claimed.id,
      payload: claimed.payload as Json,
      sent_at: claimed.sent_at,
    },
    printer,
  );
}

// Calls claimAndSend, never dispatchJob: dispatchJob sweeps.
async function sendStranded(
  locationId: string,
  rows: SweepRow[],
  printer: PrinterRow,
): Promise<void> {
  for (const row of rows) {
    try {
      await claimAndSend(locationId, row.id, printer);
    } catch (err) {
      console.error("sweepLocation: stranded send failed", err);
    }
  }
}

/**
 * Idempotent pass for one location, run at the start of every pull, status
 * read and push dispatch: times out jobs, and sends vendor_cloud jobs whose
 * dispatch was lost. There is no scheduler: a location nobody asks about has
 * no jobs waiting on anything either. The sends run after the response unless
 * `sendNow` is set, which a dispatch uses to keep older jobs ahead of its own.
 */
export async function sweepLocation(
  locationId: string,
  { sendNow = false }: { sendNow?: boolean } = {},
): Promise<void> {
  const rows = await readSweepRows(locationId);
  if (!rows || rows.length === 0) return;

  const printer = await getPrinterByLocation(locationId);
  const now = Date.now();
  let budget = RECONCILE_LIMIT;

  for (const row of rows) {
    if (row.status === "queued") await expireIfStale(row, now, locationId);
  }

  // Rows arrive in id order; the longest-waiting get the maker queries.
  const sent = rows
    .filter((r) => r.status === "sent")
    .sort((a, b) => Date.parse(a.sent_at ?? "") - Date.parse(b.sent_at ?? ""));
  for (const row of sent) {
    const spent = await resolveSentJob(row, printer, {
      now,
      budget,
      locationId,
    });
    if (spent) budget -= 1;
  }

  if (printer?.connector !== "vendor_cloud") return;
  const stranded = strandedRows(rows, now);
  if (stranded.length === 0) return;
  const send = () => sendStranded(locationId, stranded, printer);
  if (sendNow) await send();
  else runAfterResponse("sweepLocation: stranded send", send);
}

/**
 * Fails queued jobs that never got a booth within the expiry window and tells
 * the calling kit. sweepLocation only sees routed jobs, so without this an
 * unrouted job would sit queued forever. Never throws: it runs inside page
 * loads and job creation, where a sweep problem must not break the request.
 */
export async function sweepUnroutedJobs(vendorId: string): Promise<void> {
  try {
    const supabase = await createServiceClient();
    const { data, error } = await supabase
      .from("print_jobs")
      .select("id, created_at, requeued_at")
      .eq("vendor_id", vendorId)
      .eq("status", "queued")
      .is("location_id", null)
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) {
      console.error("sweepUnroutedJobs failed", error.message);
      return;
    }
    const now = Date.now();
    for (const row of data ?? []) {
      const since = new Date(row.requeued_at ?? row.created_at).getTime();
      if (now - since <= JOB_EXPIRY_MS) continue;
      await updatePrintJobStatus(row.id, "failed", "unrouted", {
        locationId: null,
        expectedStatus: "queued",
        requeuedAt: row.requeued_at,
      });
    }
  } catch (err) {
    console.error("sweepUnroutedJobs failed", err);
  }
}

/** Unrouted sweep plus the timeout pass for each of the vendor's booths. */
export async function sweepVendorJobs(vendorId: string): Promise<void> {
  try {
    const locations = await listActiveLocations(vendorId);
    await Promise.allSettled([
      sweepUnroutedJobs(vendorId),
      ...locations.map((l) => sweepLocation(l.id)),
    ]);
  } catch (err) {
    console.error("sweepVendorJobs failed", err);
  }
}

/**
 * Push connectors send after an atomic claim; pull connectors wait for the
 * device. Callers catch dispatch failures separately from successful creation
 * or requeue, so delivery outages do not change those primary results. A
 * location in `swept` is not swept again.
 */
export async function dispatchJob(
  jobId: string,
  swept: Set<string> = new Set(),
): Promise<void> {
  const supabase = await createServiceClient();
  const { data: job, error } = await supabase
    .from("print_jobs")
    .select("id, location_id, status")
    .eq("id", jobId)
    .maybeSingle();

  if (error || !job || !job.location_id) return;

  const printer = await getPrinterByLocation(job.location_id);
  if (!printer) return;
  if (printer.connector !== "vendor_cloud") return;

  if (!swept.has(job.location_id)) {
    swept.add(job.location_id);
    await sweepLocation(job.location_id, { sendNow: true });
  }

  await claimAndSend(job.location_id, job.id, printer);
}

async function inQueueOrder(jobIds: string[]): Promise<string[]> {
  if (jobIds.length < 2) return jobIds;
  try {
    const supabase = await createServiceClient();
    const { data, error } = await supabase
      .from("print_jobs")
      .select("id, created_at, requeued_at, source_ref")
      .in("id", jobIds);
    if (error || data?.length !== jobIds.length) return jobIds;
    return [...data].sort(compareQueueOrder).map((row) => row.id);
  } catch (err) {
    console.error("dispatchJobs: order lookup failed", err);
    return jobIds;
  }
}

/**
 * Sends several jobs one after another in label order, since a maker prints in
 * the order it receives them. One failure does not stop the rest.
 */
export async function dispatchJobs(jobIds: string[]): Promise<void> {
  const swept = new Set<string>();
  for (const id of await inQueueOrder(jobIds)) {
    try {
      await dispatchJob(id, swept);
    } catch (err) {
      console.error("dispatchJob failed", id, err);
    }
  }
}
