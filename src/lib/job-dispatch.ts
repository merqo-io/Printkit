import { createServiceClient } from "@/lib/supabase/server";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { getPrinterByLocation, type PrinterRow } from "@/lib/printers";
import { listActiveLocations } from "@/lib/print-locations";
import {
  sendVendorCloudJob,
  reconcileVendorCloudJob,
} from "@/lib/connectors/vendor-cloud/service";
import { TIMEOUT_MS } from "@/lib/connectors/vendor-cloud/feie";
import { MAX_PARTS } from "@/lib/connectors/vendor-cloud/feie-markup";
import {
  JOB_EXPIRY_MS,
  CONFIRM_TIMEOUT_MS,
  VENDOR_CLOUD_CONFIRM_TIMEOUT_MS,
} from "@/lib/job-expiry";
import { runAfterResponse } from "@/lib/after-response";
import { compareQueueOrder, type QueuedOrder } from "@/lib/queue-order";
import type { Database, Json } from "@/lib/types";

export type ClaimedJob = Database["printkit"]["Tables"]["print_jobs"]["Row"];

const RECONCILE_AFTER_MS = 60_000;
const RECONCILE_LIMIT = 10;
// A sent job the maker was never asked about is still failed by this age.
const UNASKED_SENT_MAX_MS = 3_600_000;
// The longest send (a split Feie receipt, one timed-out request per part) plus
// a margin. A claimed job without the maker's id is being sent for this long;
// an older one lost its sender.
const IN_FLIGHT_MS = MAX_PARTS * TIMEOUT_MS + 15_000;
// Well under the maxDuration of 300 that the entry points export, since the
// request's own time counts too, so a drain stops between two sends.
const DRAIN_BUDGET_MS = 120_000;
// A maker that is down costs a timeout and a failed label per try.
const MAX_MAKER_FAILURES = 3;
// Claims in a row lost or given back to another drain before this one stops.
const MAX_LOST_CLAIMS = 5;
const LOST_CLAIM_PAUSE_MS = 200;

/**
 * The only path from 'queued' to 'sent'. The SQL function holds the row
 * lock and the update in one statement, so two devices polling at once can
 * never both claim the same job. "error" is a claim that could not be tried,
 * which a drain must tell from one another sender won.
 */
async function tryClaim(
  locationId: string,
  jobId?: string,
): Promise<ClaimedJob | "error" | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.rpc("claim_job", {
    p_location_id: locationId,
    p_job_id: jobId ?? null,
  });

  if (error) {
    console.error("claimJob failed", error.message);
    return "error";
  }
  const rows = (data ?? []) as ClaimedJob[];
  return rows[0] ?? null;
}

export async function claimJob(
  locationId: string,
  jobId?: string,
): Promise<ClaimedJob | null> {
  const claimed = await tryClaim(locationId, jobId);
  return claimed === "error" ? null : claimed;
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

type QueueRow = QueuedOrder & { sent_at?: string | null };

const QUEUE_COLUMNS = "id, created_at, requeued_at, sent_at, source_ref";

// One claim of one job: a requeued job claimed again is another attempt.
const attemptKey = (row: { id: string; sent_at?: string | null }) =>
  `${row.id}@${row.sent_at}`;

/**
 * Jobs at the booth that another sender holds right now, or null when that
 * cannot be read. `own` are the attempts this drain made itself.
 */
async function readInFlight(
  locationId: string,
  own: Set<string>,
): Promise<QueueRow[] | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("print_jobs")
    .select(QUEUE_COLUMNS)
    .eq("location_id", locationId)
    .eq("status", "sent")
    .is("driver_ref", null)
    .gt("sent_at", new Date(Date.now() - IN_FLIGHT_MS).toISOString());
  if (error) {
    console.error("drainLocation: in-flight read failed", error.message);
    return null;
  }
  return (data ?? []).filter((row) => !own.has(attemptKey(row)));
}

/**
 * The next job to send. Chosen here rather than by claim_job, which without
 * migration 0021 takes the labels of one batch in no particular order.
 */
async function nextQueued(locationId: string): Promise<QueueRow | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("print_jobs")
    .select(QUEUE_COLUMNS)
    .eq("location_id", locationId)
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error) {
    console.error("drainLocation: queue read failed", error.message);
    return null;
  }
  const cutoff = Date.now() - JOB_EXPIRY_MS;
  const open = (data ?? []).filter(
    (row) => Date.parse(row.requeued_at ?? row.created_at) > cutoff,
  );
  return open.sort(compareQueueOrder)[0] ?? null;
}

// Puts a claimed, unsent job back where it was: requeued_at stays untouched.
// Tried twice: a claim left behind has no maker id, so a later sweep would
// fail a job that was never sent.
async function releaseClaim(job: ClaimedJob): Promise<void> {
  const { id, sent_at } = job;
  if (!sent_at) return;
  const release = async () => {
    const supabase = await createServiceClient();
    const { error } = await supabase
      .from("print_jobs")
      .update({ status: "queued", sent_at: null })
      .eq("id", id)
      .eq("status", "sent")
      .eq("sent_at", sent_at)
      .is("driver_ref", null);
    if (error) throw new Error(error.message);
  };
  try {
    await release().catch(release);
  } catch (err) {
    console.error("drainLocation: release failed", id, err);
  }
}

// By claim time and then id, so exactly one of two rivals gives way.
function claimedBefore(rival: QueueRow, job: ClaimedJob): boolean {
  if (rival.sent_at === job.sent_at) return rival.id < job.id;
  return (rival.sent_at ?? "") < (job.sent_at ?? "");
}

/**
 * Claims the next job. Two drains can both find the booth idle and claim one
 * job each; the one that claimed later gives its job back. "lost" means read
 * the queue again, "stop" that there is nothing for this drain to do.
 */
async function claimNext(
  locationId: string,
  own: Set<string>,
): Promise<ClaimedJob | "lost" | "stop"> {
  const busy = await readInFlight(locationId, own);
  if (!busy || busy.length > 0) return "stop";
  const next = await nextQueued(locationId);
  if (!next) return "stop";
  const claimed = await tryClaim(locationId, next.id);
  if (claimed === "error") return "stop";
  if (!claimed) return "lost";

  const rivals = await readInFlight(
    locationId,
    new Set([...own, attemptKey(claimed)]),
  );
  // Unable to tell whether another drain is sending, so sending is not safe.
  if (!rivals) {
    await releaseClaim(claimed);
    return "stop";
  }
  if (rivals.some((rival) => claimedBefore(rival, claimed))) {
    await releaseClaim(claimed);
    return "lost";
  }
  own.add(attemptKey(claimed));
  return claimed;
}

/** Whether the maker took the job; a thrown error counts as not. */
async function sendClaimed(
  job: ClaimedJob,
  printer: PrinterRow,
): Promise<boolean> {
  try {
    return await sendVendorCloudJob(
      { id: job.id, payload: job.payload as Json, sent_at: job.sent_at },
      printer,
    );
  } catch (err) {
    console.error("drainLocation: send failed", job.id, err);
    return false;
  }
}

/**
 * Sends a vendor_cloud booth's queue one job at a time, oldest first, until it
 * is empty. A drain that finds another one sending leaves: that one reads the
 * queue again after every send, so it picks up whatever was added. Stops
 * after consecutive maker failures, leaving the rest queued for a later sweep.
 */
async function drainLocation(
  locationId: string,
  printer: PrinterRow,
): Promise<void> {
  const deadline = Date.now() + DRAIN_BUDGET_MS;
  const own = new Set<string>();
  let failures = 0;
  let lost = 0;
  while (
    Date.now() < deadline &&
    failures < MAX_MAKER_FAILURES &&
    lost < MAX_LOST_CLAIMS
  ) {
    const job = await claimNext(locationId, own);
    if (job === "stop") return;
    if (job === "lost") {
      lost += 1;
      await new Promise((resolve) => setTimeout(resolve, LOST_CLAIM_PAUSE_MS));
      continue;
    }
    lost = 0;
    failures = (await sendClaimed(job, printer)) ? 0 : failures + 1;
  }
}

/**
 * Idempotent pass for one location, run at the start of every pull, status
 * read and push dispatch: times out jobs, then has a vendor_cloud booth's
 * queue drained after the response. There is no scheduler: a location nobody
 * asks about has no jobs waiting on anything either.
 */
export async function sweepLocation(locationId: string): Promise<void> {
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
  if (!rows.some((r) => r.status === "queued")) return;
  runAfterResponse("sweepLocation: drain", () =>
    drainLocation(locationId, printer),
  );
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
 * Push connectors are sent to by the booth's drain, which the sweep starts;
 * pull connectors wait for the device. So dispatching jobs means sweeping
 * each of their booths once, and the drain keeps the queue's order.
 */
export async function dispatchJobs(jobIds: string[]): Promise<void> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("print_jobs")
    .select("location_id")
    .in("id", jobIds);
  if (error) {
    console.error("dispatchJobs failed", error.message);
    return;
  }
  const booths = new Set(
    (data ?? []).flatMap((row) => (row.location_id ? [row.location_id] : [])),
  );
  for (const locationId of booths) {
    const printer = await getPrinterByLocation(locationId);
    if (printer?.connector === "vendor_cloud") await sweepLocation(locationId);
  }
}

/**
 * Callers catch dispatch failures separately from successful creation or
 * requeue, so delivery outages do not change those primary results.
 */
export async function dispatchJob(jobId: string): Promise<void> {
  await dispatchJobs([jobId]);
}
