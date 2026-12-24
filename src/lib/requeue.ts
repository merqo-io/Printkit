import { createServiceClient } from "@/lib/supabase/server";
import { runAfterResponse } from "@/lib/after-response";
import { dispatchJobs } from "@/lib/job-dispatch";
import { notifyBatchStatus, resolveLocationRef } from "@/lib/print-jobs";
import { receiptSourceRef, RECEIPT_VARIANTS } from "@/lib/receipt-job";
import type { Json } from "@/lib/types";
import {
  LABELS_NOT_ENTITLED,
  vendorHasLabelAccess,
} from "@/lib/vendor-entitlement";

type ServiceClient = Awaited<ReturnType<typeof createServiceClient>>;
type BatchStatus = Awaited<ReturnType<typeof notifyBatchStatus>>;

const JOB_COLUMNS =
  "id, status, payload, location_id, sent_at, requeued_at, created_at";

type OrderJob = {
  id: string;
  status: string;
  payload: Json;
  location_id: string | null;
  sent_at: string | null;
  requeued_at: string | null;
  created_at: string;
};

export type RequeueOrderInput = {
  vendorId: string;
  sourceKit: string;
  sourceRef: string;
  locationRef?: string;
};

export type RequeueOrderResult =
  | {
      ok: true;
      id: string;
      status: "queued" | "printed";
      requeued: number;
      attemptAt: string;
    }
  | { ok: false; status: number; error: string; code?: string };

const UNAVAILABLE = {
  ok: false,
  status: 503,
  error: "Could not requeue the print job.",
} as const;

const NOT_ENTITLED = {
  ok: false,
  status: 403,
  error: LABELS_NOT_ENTITLED,
  code: LABELS_NOT_ENTITLED,
} as const;

const NOT_FOUND = {
  ok: false,
  status: 404,
  error: "Order not found",
  code: "order_not_found",
} as const;

const PURGED = {
  ok: false,
  status: 410,
  error: "This order is too old to reprint",
  code: "payload_expired",
} as const;

/**
 * Puts the failed jobs among `jobIds` back in the queue. One statement, so all
 * of them share `requeued_at` and print in their original order, and no
 * still-failed sibling makes a batch report "failed" a second time. The caller
 * leaves out jobs whose payload was purged. Null when the write failed.
 */
export async function requeueFailedJobs(
  vendorId: string,
  jobIds: string[],
): Promise<{
  jobIds: string[];
  requeuedAt: string;
  batches: Map<string, BatchStatus>;
} | null> {
  const supabase = await createServiceClient();
  const requeuedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from("print_jobs")
    .update({
      status: "queued",
      failure_reason: null,
      requeued_at: requeuedAt,
      sent_at: null,
      driver_ref: null,
    })
    .in("id", jobIds)
    .eq("vendor_id", vendorId)
    .eq("status", "failed")
    .select("id, batch_id");
  if (error || !data) {
    console.error("requeueFailedJobs failed", error?.message ?? "no rows");
    return null;
  }
  const batches = new Map<string, BatchStatus>();
  for (const { batch_id } of data) {
    if (batch_id && !batches.has(batch_id)) {
      batches.set(
        batch_id,
        await notifyBatchStatus(batch_id, { skipFailed: true }),
      );
    }
  }
  return { jobIds: data.map((row) => row.id), requeuedAt, batches };
}

type Order = { id: string; batchId: string | null; jobs: OrderJob[] };

/** Undefined when a read failed; null when the vendor has no such order. */
async function findOrder(
  supabase: ServiceClient,
  input: RequeueOrderInput,
): Promise<Order | null | undefined> {
  const { data: batch, error: batchError } = await supabase
    .from("print_batches")
    .select("id")
    .eq("source_kit", input.sourceKit)
    .eq("source_ref", input.sourceRef)
    .eq("vendor_id", input.vendorId)
    .maybeSingle();
  if (batchError) return undefined;
  if (batch) {
    const { data, error } = await supabase
      .from("print_jobs")
      .select(JOB_COLUMNS)
      .eq("batch_id", batch.id)
      .eq("vendor_id", input.vendorId)
      .order("created_at");
    if (error || !data) return undefined;
    return { id: batch.id, batchId: batch.id, jobs: data };
  }

  const { data: single, error: singleError } = await supabase
    .from("print_jobs")
    .select(JOB_COLUMNS)
    .eq("source_kit", input.sourceKit)
    .eq("source_ref", input.sourceRef)
    .eq("vendor_id", input.vendorId)
    .maybeSingle();
  if (singleError) return undefined;
  if (single) return { id: single.id, batchId: null, jobs: [single] };

  const refs = RECEIPT_VARIANTS.map((v) =>
    receiptSourceRef(input.sourceRef, v),
  );
  const { data: pair, error: pairError } = await supabase
    .from("print_jobs")
    .select(`${JOB_COLUMNS}, source_ref`)
    .eq("source_kit", input.sourceKit)
    .eq("job_type", "receipt")
    .in("source_ref", refs)
    .eq("vendor_id", input.vendorId)
    .order("created_at");
  if (pairError || !pair) return undefined;
  // The customer copy's id is the one the kit was given.
  const first = pair.find((job) => job.source_ref === refs[0]) ?? pair[0];
  return first ? { id: first.id, batchId: null, jobs: pair } : null;
}

function isPurged(payload: Json): boolean {
  return (
    typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload) &&
    Object.keys(payload).length === 0
  );
}

/**
 * Gives jobs with no usable booth one before they are queued, as job creation
 * would. With none to give, they stay unrouted and expire as such. False when
 * a read or write failed.
 */
async function routeUnrouted(
  supabase: ServiceClient,
  input: RequeueOrderInput,
  jobs: OrderJob[],
): Promise<boolean> {
  const { data: active, error } = await supabase
    .from("print_locations")
    .select("id")
    .eq("vendor_id", input.vendorId)
    .eq("active", true);
  if (error || !active) return false;
  const activeIds = new Set(active.map((location) => location.id));
  const stranded = jobs.filter(
    (job) => !job.location_id || !activeIds.has(job.location_id),
  );
  if (stranded.length === 0) return true;

  let named: string | null = null;
  if (input.locationRef) {
    try {
      named = await resolveLocationRef(
        input.sourceKit,
        input.locationRef,
        input.vendorId,
        { throwOnError: true },
      );
    } catch (err) {
      // Carrying on would overwrite the job's booth with null.
      console.error("requeueOrder: booth lookup failed", err);
      return false;
    }
  }
  const locationId = named ?? (active.length === 1 ? active[0].id : null);
  const { error: writeError } = await supabase
    .from("print_jobs")
    .update({ location_id: locationId })
    .in(
      "id",
      stranded.map((job) => job.id),
    )
    .eq("vendor_id", input.vendorId)
    .eq("status", "failed");
  return !writeError;
}

/**
 * The callback's `attempt_at` form: six fractional digits and Z, keeping the
 * microseconds the database returns so a kit can compare the two.
 */
function attemptStamp(timestamp: string): string {
  const [, seconds, fraction = ""] =
    /^([^.Z+]+)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(timestamp) ?? [];
  return seconds ? `${seconds}.${fraction.padEnd(6, "0")}Z` : timestamp;
}

/** The newest attempt a status callback would carry for any of these jobs. */
function latestAttempt(jobs: OrderJob[]): string {
  return jobs
    .map((job) =>
      attemptStamp(job.sent_at ?? job.requeued_at ?? job.created_at),
    )
    .sort()
    .at(-1)!;
}

async function auditRequeue(
  supabase: ServiceClient,
  input: RequeueOrderInput,
  targetId: string,
  requeued: number,
): Promise<void> {
  try {
    const { error } = await supabase.from("admin_audit").insert({
      admin_id: input.vendorId,
      action: "manual_reprint_triggered",
      target_id: targetId,
      detail: { source: "kit", kit: input.sourceKit, requeued },
    });
    if (error)
      console.error("requeueOrder: admin_audit insert failed", error.message);
  } catch (err) {
    console.error("requeueOrder: admin_audit insert rejected", err);
  }
}

type Requeued = Awaited<ReturnType<typeof requeueFailedJobs>>;

/** Routes, requeues, then dispatches and audits. Null when a read or write failed. */
async function requeueAndFollowUp(
  supabase: ServiceClient,
  input: RequeueOrderInput,
  orderId: string,
  jobs: OrderJob[],
): Promise<Requeued> {
  if (!(await routeUnrouted(supabase, input, jobs))) return null;
  const outcome = await requeueFailedJobs(
    input.vendorId,
    jobs.map((job) => job.id),
  );
  if (!outcome || outcome.jobIds.length === 0) return outcome;
  runAfterResponse("requeueOrder: dispatch", () =>
    dispatchJobs(outcome.jobIds),
  );
  await auditRequeue(supabase, input, orderId, outcome.jobIds.length);
  return outcome;
}

async function batchResult(
  batchId: string,
  outcome: Requeued,
  purgedRemain: boolean,
): Promise<RequeueOrderResult> {
  const batch = outcome?.batches.has(batchId)
    ? outcome.batches.get(batchId)
    : await notifyBatchStatus(batchId, { skipFailed: true });
  if (!batch) return UNAVAILABLE;
  // A label that failed again before this read leaves the batch "failed" with
  // its old timestamp, so "queued" would hide that failure from the kit. A
  // repeated call is safe.
  if (outcome && !purgedRemain && batch.status === "failed") return UNAVAILABLE;
  const requeued = outcome?.jobIds.length ?? 0;
  return {
    ok: true,
    id: batchId,
    status: requeued === 0 && batch.status === "printed" ? "printed" : "queued",
    requeued,
    attemptAt: attemptStamp(batch.updatedAt),
  };
}

/** For a single label or a receipt pair, which have no batch to report. */
async function jobsResult(
  supabase: ServiceClient,
  input: RequeueOrderInput,
  order: Order,
  outcome: Requeued,
): Promise<RequeueOrderResult> {
  if (outcome && outcome.jobIds.length > 0) {
    return {
      ok: true,
      id: order.id,
      status: "queued",
      requeued: outcome.jobIds.length,
      attemptAt: attemptStamp(outcome.requeuedAt),
    };
  }
  // An outcome with no rows means a concurrent call got there after the read.
  const current = outcome ? await findOrder(supabase, input) : order;
  // Failed again since the other call: "queued" would hide it from the kit.
  if (!current || current.jobs.some((job) => job.status === "failed"))
    return UNAVAILABLE;
  return {
    ok: true,
    id: current.id,
    status: current.jobs.every((job) => job.status === "printed")
      ? "printed"
      : "queued",
    requeued: 0,
    attemptAt: latestAttempt(current.jobs),
  };
}

/**
 * Requeues only the failed jobs of one kit order, so a kit's "reprint" never
 * duplicates a label that printed or is still on its way. Repeating the call is
 * safe: the second one finds nothing failed.
 */
export async function requeueOrder(
  input: RequeueOrderInput,
): Promise<RequeueOrderResult> {
  const access = await vendorHasLabelAccess(input.vendorId);
  if (access === null) return UNAVAILABLE;
  if (!access) return NOT_ENTITLED;

  const supabase = await createServiceClient();
  const order = await findOrder(supabase, input);
  if (order === undefined) return UNAVAILABLE;
  if (order === null) return NOT_FOUND;

  const failed = order.jobs.filter((job) => job.status === "failed");
  const printable = failed.filter((job) => !isPurged(job.payload));
  if (failed.length > 0 && printable.length === 0) return PURGED;

  let outcome: Requeued = null;
  if (printable.length > 0) {
    outcome = await requeueAndFollowUp(supabase, input, order.id, printable);
    if (!outcome) return UNAVAILABLE;
  }

  return order.batchId
    ? batchResult(order.batchId, outcome, printable.length < failed.length)
    : jobsResult(supabase, input, order, outcome);
}
