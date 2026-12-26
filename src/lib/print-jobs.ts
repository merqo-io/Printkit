import { createServiceClient } from "@/lib/supabase/server";
import { notifyKitPrintStatus } from "@/lib/kit-callback";
import { recordOpsEvent } from "@/lib/ops-events";
import { alertOperatorOfPrintFailure } from "@/lib/operator-alert";
import { BENCH_SOURCE_KIT, TEST_PRINT_SOURCE_KIT } from "@/lib/test-print";
import { runAfterResponse } from "@/lib/after-response";
import { dispatchJobs, sweepUnroutedJobs } from "@/lib/job-dispatch";
import {
  resolveActiveLocation,
  listActiveLocations,
  resolveLocationAlias,
  type LookupOptions,
} from "@/lib/print-locations";
import type { Json } from "@/lib/types";
import { labelBatchSchema, type LabelBatch } from "@/lib/label-batch";
import {
  RECEIPT_VARIANTS,
  readReceiptJob,
  receiptJobPayload,
  receiptSourceRef,
  splitReceiptRef,
} from "@/lib/receipt-job";
import {
  parseReceiptPayload,
  type ReceiptPayload,
} from "@/lib/receipt-payload";
import {
  LABELS_NOT_ENTITLED,
  vendorHasLabelAccess,
} from "@/lib/vendor-entitlement";

export type CreatePrintJobInput = {
  vendorId: string;
  payload: Record<string, unknown>;
  sourceKit: string;
  sourceRef: string;
  locationRef?: string;
  // The DB column still only accepts 'label' (0001_printkit_core.sql) — this
  // just lets a caller be explicit rather than relying on the insert's own
  // default, so the API shape isn't hardcoded to one job type.
  jobType?: string;
  labels?: LabelBatch;
};

export type ReceiptJobIds = { customer: string; kitchen: string };

export type CreatePrintJobResult =
  | { ok: true; id: string; jobIds?: ReceiptJobIds; replayed?: boolean }
  | { ok: false; status: number; error: string };

/**
 * Reconciles a batch's aggregate status and tells the kit a terminal outcome.
 * Null when it could not be read. `skipFailed` is for a requeue: the batch can
 * still read "failed" there, and that failure was already reported.
 */
export async function notifyBatchStatus(
  batchId: string,
  { skipFailed = false }: { skipFailed?: boolean } = {},
): Promise<{ status: string; updatedAt: string } | null> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase.rpc("label_batch_status", {
    p_batch_id: batchId,
  });
  const batch = data?.[0];
  if (error || !batch) return null;
  const { source_kit, source_ref, status, updated_at } = batch;
  if (status === "printed" || (status === "failed" && !skipFailed)) {
    runAfterResponse("notifyKitPrintStatus", () =>
      notifyKitPrintStatus(source_kit, source_ref, status, updated_at),
    );
  }
  return { status, updatedAt: updated_at };
}

/**
 * Best-effort `locationRef` -> `location_id` resolution. Never throws unless
 * `throwOnError` is set, since a routing failure must not block job creation. `resolveActiveLocation` isn't itself vendor-scoped, so a
 * match belonging to a different vendor is treated as unresolved rather
 * than silently routing the job somewhere that vendor's bridges will
 * never poll.
 */
export async function resolveLocationRef(
  sourceKit: string,
  locationRef: string,
  vendorId: string,
  options?: LookupOptions,
): Promise<string | null> {
  try {
    const location = await resolveActiveLocation(
      sourceKit,
      locationRef,
      options,
    );
    if (location && location.vendorId === vendorId) return location.id;
    return await resolveLocationAlias(
      vendorId,
      sourceKit,
      locationRef,
      options,
    );
  } catch (err) {
    if (options?.throwOnError) throw err;
    console.error("resolveActiveLocation failed", err);
  }
  return null;
}

/**
 * Single-booth vendors have no routing ambiguity — auto-deliver to their
 * one active location rather than leaving the job permanently unrouted.
 * Best-effort, same never-throws contract as resolveLocationRef.
 */
async function resolveSingleActiveLocation(
  vendorId: string,
): Promise<string | null> {
  try {
    const activeLocations = await listActiveLocations(vendorId);
    if (activeLocations.length === 1) return activeLocations[0].id;
  } catch (err) {
    console.error("listActiveLocations failed", err);
  }
  return null;
}

function batchErrorStatus(code: string | undefined): number {
  if (code === "23505") return 409;
  if (code === "23514") return 422;
  if (code === "23503") return 400;
  return 500;
}

async function createLabelBatch(
  input: CreatePrintJobInput,
  locationId: string | null,
): Promise<CreatePrintJobResult> {
  const labels = labelBatchSchema.safeParse(input.labels);
  if (!labels.success || (input.jobType ?? "label_batch") !== "label_batch") {
    console.error("create_label_batch failed", "invalid label batch");
    return { ok: false, status: 400, error: "Invalid label batch." };
  }
  const supabase = await createServiceClient();
  const { data, error } = await supabase.rpc("create_label_batch", {
    p_vendor_id: input.vendorId,
    p_source_kit: input.sourceKit,
    p_source_ref: input.sourceRef,
    p_payload: input.payload as Json,
    p_labels: labels.data as Json,
    p_location_id: locationId,
    p_location_ref: input.locationRef ?? null,
  });
  if (error || !data?.[0]) {
    console.error(
      "create_label_batch failed",
      error
        ? {
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint,
          }
        : "no row returned",
    );
    return {
      ok: false,
      status: batchErrorStatus(error?.code),
      error: "Could not create label batch.",
    };
  }
  // Sent after the response: the calling kit must not wait on a printer maker.
  // Only queued children can be claimed; retries never requeue sent labels.
  const jobIds = data[0].job_ids;
  runAfterResponse("createLabelBatch: dispatch", () => dispatchJobs(jobIds));
  // A repeat request also repairs a lost terminal callback, without printing again.
  if (!(await notifyBatchStatus(data[0].id)))
    console.error("Batch status reconciliation failed");
  return { ok: true, id: data[0].id };
}

export type InsertReceiptPairInput = {
  vendorId: string;
  payload: ReceiptPayload;
  sourceKit: string;
  sourceRef: string;
  locationId: string | null;
  locationRef?: string;
};

export type InsertReceiptPairResult =
  | { ok: true; jobIds: ReceiptJobIds; replayed: boolean }
  | { ok: false; status: number; error: string };

/**
 * Stores one order as a customer and a kitchen job. The unique
 * (source_kit, source_ref) pair makes a retry find the existing rows; it is
 * only a replay when they still hold the same order.
 */
export async function insertReceiptPair(
  input: InsertReceiptPairInput,
): Promise<InsertReceiptPairResult> {
  const supabase = await createServiceClient();
  const refs = RECEIPT_VARIANTS.map((v) =>
    receiptSourceRef(input.sourceRef, v),
  );
  const { data, error } = await supabase
    .from("print_jobs")
    .insert(
      RECEIPT_VARIANTS.map((variant, i) => ({
        vendor_id: input.vendorId,
        job_type: "receipt",
        payload: receiptJobPayload(input.payload, variant) as unknown as Json,
        source_kit: input.sourceKit,
        source_ref: refs[i],
        location_id: input.locationId,
        location_ref: input.locationRef ?? null,
      })),
    )
    .select("id, source_ref");
  if (!error && data) return pairResult(data, refs, false);
  if (error?.code === "23503") {
    return { ok: false, status: 400, error: "Unknown vendor_id." };
  }
  if (error?.code !== "23505") {
    console.error("insertReceiptPair failed", error?.message);
    return { ok: false, status: 500, error: "Could not create print job." };
  }
  const { data: existing, error: readError } = await supabase
    .from("print_jobs")
    .select("id, source_ref, payload")
    .eq("source_kit", input.sourceKit)
    .eq("vendor_id", input.vendorId)
    .in("source_ref", refs);
  const sameOrder = (existing ?? []).every(
    (row) =>
      JSON.stringify(readReceiptJob(row.payload)?.payload) ===
      JSON.stringify(input.payload),
  );
  if (readError || !existing || existing.length !== refs.length) {
    return {
      ok: false,
      status: 409,
      error: "A print job already exists for this order.",
    };
  }
  if (!sameOrder) {
    return {
      ok: false,
      status: 422,
      error: "A different receipt already exists for this order.",
    };
  }
  return pairResult(existing, refs, true);
}

function pairResult(
  rows: { id: string; source_ref: string }[],
  refs: string[],
  replayed: boolean,
): InsertReceiptPairResult {
  const idFor = (ref: string) => rows.find((r) => r.source_ref === ref)?.id;
  const customer = idFor(refs[0]);
  const kitchen = idFor(refs[1]);
  if (!customer || !kitchen) {
    console.error(
      "insertReceiptPair result incomplete",
      `rows=${rows.length} customer=${Boolean(customer)} kitchen=${Boolean(kitchen)}`,
    );
    return { ok: false, status: 500, error: "Could not create print job." };
  }
  return { ok: true, jobIds: { customer, kitchen }, replayed };
}

async function createReceiptJobs(
  input: CreatePrintJobInput,
  locationId: string | null,
): Promise<CreatePrintJobResult> {
  const parsed = parseReceiptPayload(input.payload);
  if (!parsed.ok) return { ok: false, status: 422, error: parsed.error };
  const result = await insertReceiptPair({
    vendorId: input.vendorId,
    payload: parsed.payload,
    sourceKit: input.sourceKit,
    sourceRef: input.sourceRef,
    locationId,
    locationRef: input.locationRef,
  });
  if (!result.ok) return result;
  const { customer, kitchen } = result.jobIds;
  runAfterResponse("createReceiptJobs: dispatch", () =>
    dispatchJobs([customer, kitchen]),
  );
  return {
    ok: true,
    id: result.jobIds.customer,
    jobIds: result.jobIds,
    replayed: result.replayed,
  };
}

/**
 * A kit repeats a request when it never heard back, which can include the
 * outcome: tell it again. The receiver ignores an attempt it already has.
 */
async function replayTerminalStatus(input: CreatePrintJobInput): Promise<void> {
  try {
    const supabase = await createServiceClient();
    const { data } = await supabase
      .from("print_jobs")
      .select(
        "status, job_type, batch_id, source_kit, source_ref, sent_at, requeued_at, created_at",
      )
      .eq("source_kit", input.sourceKit)
      .eq("source_ref", input.sourceRef)
      .eq("vendor_id", input.vendorId)
      .maybeSingle();
    if (data?.status === "printed" || data?.status === "failed") {
      await propagateStatus(data, data.status);
    }
  } catch (err) {
    console.error("replayTerminalStatus failed", err);
  }
}

/**
 * Creates a queued print_jobs row. `(source_kit, source_ref)` is unique
 * (0003_printkit_print_jobs_idempotency.sql) — a retried call for the same
 * source order returns a clean 409, not a generic 500.
 */
export async function createPrintJob(
  input: CreatePrintJobInput,
): Promise<CreatePrintJobResult> {
  // Every print_jobs row is a label, so each path that inserts or requeues one
  // must pass this gate or a lapsed vendor could print around it.
  const access = await vendorHasLabelAccess(input.vendorId);
  if (access === null) {
    return { ok: false, status: 503, error: "Could not create print job." };
  }
  if (!access) {
    return { ok: false, status: 403, error: LABELS_NOT_ENTITLED };
  }

  // Orders that waited too long for a booth are failed now, so a long-stale
  // unrouted job never lingers just because nobody opened the dashboard.
  await sweepUnroutedJobs(input.vendorId);

  let locationId = input.locationRef
    ? await resolveLocationRef(
        input.sourceKit,
        input.locationRef,
        input.vendorId,
      )
    : null;

  if (locationId === null) {
    locationId = await resolveSingleActiveLocation(input.vendorId);
  }

  if (input.labels !== undefined) return createLabelBatch(input, locationId);
  if (input.jobType === "receipt") return createReceiptJobs(input, locationId);
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("print_jobs")
    .insert({
      vendor_id: input.vendorId,
      job_type: input.jobType ?? "label",
      payload: input.payload as unknown as Json,
      source_kit: input.sourceKit,
      source_ref: input.sourceRef,
      location_id: locationId,
      location_ref: input.locationRef ?? null,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      await replayTerminalStatus(input);
      return {
        ok: false,
        status: 409,
        error: "A print job already exists for this order.",
      };
    }
    if (error.code === "23503") {
      return {
        ok: false,
        status: 400,
        error: "Unknown vendor_id.",
      };
    }
    console.error("createPrintJob failed", error.message);
    return { ok: false, status: 500, error: "Could not create print job." };
  }

  runAfterResponse("createPrintJob: dispatch", () => dispatchJobs([data.id]));

  return { ok: true, id: data.id };
}

export type PrintJobStatus = "queued" | "sent" | "printed" | "failed";

/**
 * Why a job failed, in a form the dashboard and qkit can both branch on.
 * `expired` means it waited too long for a printer that never asked for it;
 * `unrouted` means no booth was ever chosen for it; `cancelled` means the
 * vendor withdrew it while it was still queued.
 */
export type PrintJobFailureReason =
  | "expired"
  | "printer_offline"
  | "driver_error"
  | "device_reported_error"
  | "unrouted"
  | "cancelled";

/** `code` tells a lost race (`not_updated`) from a row that changed but whose batch status could not be read (`batch_unread`). */
export type UpdatePrintJobStatusResult =
  | { ok: true }
  | { ok: false; error: string; code: "not_updated" | "batch_unread" };

type Conditions = {
  locationId?: string | null;
  expectedStatus?: PrintJobStatus;
  vendorId?: string;
  driverRef?: string;
  sentAt?: string | null;
  requeuedAt?: string | null;
  failureReason?: PrintJobFailureReason;
};

type Filterable<Q> = {
  eq(column: string, value: string): Q;
  is(column: string, value: null): Q;
};

function matchNullable<Q extends Filterable<Q>>(
  query: Q,
  column: string,
  value: string | null,
): Q {
  return value === null ? query.is(column, null) : query.eq(column, value);
}

// Recheck device authority and delivery state in the write itself.
function applyConditions<Q extends Filterable<Q>>(
  query: Q,
  conditions: Conditions | undefined,
): Q {
  let q = query;
  if (conditions?.locationId !== undefined)
    q = matchNullable(q, "location_id", conditions.locationId);
  if (conditions?.expectedStatus !== undefined)
    q = q.eq("status", conditions.expectedStatus);
  if (conditions?.vendorId !== undefined)
    q = q.eq("vendor_id", conditions.vendorId);
  if (conditions?.driverRef !== undefined)
    q = q.eq("driver_ref", conditions.driverRef);
  if (conditions?.failureReason !== undefined)
    q = q.eq("failure_reason", conditions.failureReason);
  // A status may recur after reprint; match the observed attempt as well.
  if (conditions?.sentAt !== undefined)
    q = matchNullable(q, "sent_at", conditions.sentAt);
  if (conditions?.requeuedAt !== undefined)
    q = matchNullable(q, "requeued_at", conditions.requeuedAt);
  return q;
}

type StatusChangedRow = {
  job_type: string;
  batch_id: string | null;
  source_kit: string;
  source_ref: string;
  sent_at: string | null;
  requeued_at: string | null;
  created_at: string;
};

/** Returns false only when a batch aggregate could not be read. */
async function propagateStatus(
  data: StatusChangedRow,
  status: PrintJobStatus,
): Promise<boolean> {
  if (data.batch_id) return (await notifyBatchStatus(data.batch_id)) !== null;
  if (status === "printed" || status === "failed") {
    // The callback's timeouts and retries must not slow this call. Kits
    // without a callback configured are no-ops.
    const attemptAt = data.sent_at ?? data.requeued_at ?? data.created_at;
    // The kit created one order; it never saw the :customer/:kitchen refs.
    const receipt =
      data.job_type === "receipt" ? splitReceiptRef(data.source_ref) : null;
    runAfterResponse("notifyKitPrintStatus", () =>
      notifyKitPrintStatus(
        data.source_kit,
        receipt ?? data.source_ref,
        status,
        attemptAt,
      ),
    );
  }
  return true;
}

/**
 * Not awaited: a print result must not depend on the alert. Call after the ops
 * event is recorded, which the alert's count reads.
 */
function alertOnFailedJob(
  job: { vendor_id: string; source_kit: string },
  status: PrintJobStatus,
  failureReason: PrintJobFailureReason | undefined,
): void {
  if (status !== "failed" || failureReason === "cancelled") return;
  if (
    job.source_kit === TEST_PRINT_SOURCE_KIT ||
    job.source_kit === BENCH_SOURCE_KIT
  )
    return;
  runAfterResponse("print failure alert", () =>
    alertOperatorOfPrintFailure(job.vendor_id, failureReason),
  );
}

/**
 * The single choke point for changing a print_jobs row's status — every
 * caller (manual reprint, the bridge's print-result handler) is a thin
 * wrapper around this, rather than each reinventing "update the row, then
 * tell qkit".
 */
export async function updatePrintJobStatus(
  jobId: string,
  status: PrintJobStatus,
  failureReason?: PrintJobFailureReason,
  conditions?: Conditions,
): Promise<UpdatePrintJobStatusResult> {
  const supabase = await createServiceClient();
  let query = supabase
    .from("print_jobs")
    .update({
      status,
      failure_reason: failureReason ?? null,
      ...(status === "printed" ? { printed_at: new Date().toISOString() } : {}),
      ...(status === "queued"
        ? {
            requeued_at: new Date().toISOString(),
            sent_at: null,
            driver_ref: null,
          }
        : {}),
    })
    .eq("id", jobId);

  query = applyConditions(query, conditions);
  const { data, error } = await query
    .select(
      "vendor_id, source_kit, source_ref, sent_at, requeued_at, created_at, batch_id, job_type",
    )
    .single();

  if (error || !data) {
    console.error("updatePrintJobStatus failed", error?.message ?? "not found");
    return {
      ok: false,
      error: "Could not update print job status.",
      code: "not_updated",
    };
  }

  if (
    status === "failed" &&
    failureReason !== "cancelled" &&
    data.source_kit !== BENCH_SOURCE_KIT
  ) {
    await recordOpsEvent(supabase, {
      vendorId: data.vendor_id,
      kind: "print_failed",
      ref: jobId,
      code: failureReason ?? "unknown",
    });
  }

  alertOnFailedJob(data, status, failureReason);

  if (!(await propagateStatus(data, status)))
    return {
      ok: false,
      error: "Could not read label batch status.",
      code: "batch_unread",
    };

  return { ok: true };
}
