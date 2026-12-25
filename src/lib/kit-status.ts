import { sweepVendorJobs } from "@/lib/job-dispatch";
import { formatAttemptAt } from "@/lib/kit-callback";
import {
  RECEIPT_VARIANTS,
  receiptSourceRef,
  splitReceiptRef,
} from "@/lib/receipt-job";
import { createServiceClient } from "@/lib/supabase/server";

export type OrderPrintStatus = {
  source_ref: string;
  status: "queued" | "printed" | "failed" | "unknown";
  attempt_at: string | null;
  failure_reason: string | null;
};

type ServiceClient = Awaited<ReturnType<typeof createServiceClient>>;

type JobRow = {
  job_type: string;
  source_ref: string;
  status: string;
  failure_reason: string | null;
  sent_at: string | null;
  requeued_at: string | null;
  created_at: string;
};

// The service-role client bypasses RLS, so every query carries both owners.
type Owner = { sourceKit: string; vendorId: string };

// A kit knows only queued, printed and failed; "sent" is still on its way.
function kitStatus(status: string): "queued" | "printed" | "failed" {
  return status === "printed" || status === "failed" ? status : "queued";
}

// Must equal the attempt_at the callback sends for the same attempt, since the
// kit orders the two by it.
function fromJob(ref: string, row: JobRow): OrderPrintStatus {
  const status = kitStatus(row.status);
  return {
    source_ref: ref,
    status,
    attempt_at: formatAttemptAt(
      row.sent_at ?? row.requeued_at ?? row.created_at,
    ),
    failure_reason: status === "failed" ? row.failure_reason : null,
  };
}

/** One order stored as a customer and a kitchen job. */
function fromReceipt(ref: string, rows: JobRow[]): OrderPrintStatus {
  const copies = rows.map((row) => fromJob(ref, row));
  const failed = copies.filter((c) => c.status === "failed");
  const unprinted = copies.filter((c) => c.status !== "printed");
  let deciding = unprinted.length ? unprinted : copies;
  if (failed.length) deciding = failed;
  // The fixed-width UTC format sorts as text.
  return deciding.reduce((latest, c) =>
    (c.attempt_at ?? "") > (latest.attempt_at ?? "") ? c : latest,
  );
}

/** Throws on any read error: a ref must never look absent because of one. */
async function readBatches(
  supabase: ServiceClient,
  owner: Owner,
  refs: string[],
): Promise<Map<string, OrderPrintStatus>> {
  const { data, error } = await supabase
    .from("print_batches")
    .select("id, source_ref")
    .eq("source_kit", owner.sourceKit)
    .eq("vendor_id", owner.vendorId)
    .in("source_ref", refs);
  if (error || !data) {
    throw new Error(error?.message ?? "print_batches read returned nothing");
  }
  const entries = await Promise.all(
    data.map(async (batch): Promise<[string, OrderPrintStatus]> => {
      const { data: rows, error: rpcError } = await supabase.rpc(
        "label_batch_status",
        { p_batch_id: batch.id },
      );
      const row = rows?.[0];
      if (rpcError || !row) {
        throw new Error(rpcError?.message ?? "label_batch_status found no row");
      }
      return [
        batch.source_ref,
        {
          source_ref: batch.source_ref,
          status: kitStatus(row.status),
          attempt_at: formatAttemptAt(row.updated_at),
          failure_reason: null,
        },
      ];
    }),
  );
  return new Map(entries);
}

/** Single labels and receipt pairs; batch children carry a batch_id. */
async function readJobs(
  supabase: ServiceClient,
  owner: Owner,
  refs: string[],
): Promise<Map<string, OrderPrintStatus>> {
  const stored = refs.flatMap((ref) => [
    ref,
    ...RECEIPT_VARIANTS.map((variant) => receiptSourceRef(ref, variant)),
  ]);
  const { data, error } = await supabase
    .from("print_jobs")
    .select(
      "job_type, source_ref, status, failure_reason, sent_at, requeued_at, created_at",
    )
    .eq("source_kit", owner.sourceKit)
    .eq("vendor_id", owner.vendorId)
    .is("batch_id", null)
    .in("source_ref", stored);
  if (error || !data) {
    throw new Error(error?.message ?? "print_jobs read returned nothing");
  }
  const found = new Map<string, OrderPrintStatus>();
  const receipts = new Map<string, JobRow[]>();
  for (const row of data) {
    const copy =
      row.job_type === "receipt" ? splitReceiptRef(row.source_ref) : null;
    if (copy) {
      receipts.set(copy.ref, [...(receipts.get(copy.ref) ?? []), row]);
    }
  }
  for (const [ref, rows] of receipts) found.set(ref, fromReceipt(ref, rows));
  // Written second so a single job wins over a receipt pair, as in create.
  for (const row of data) {
    found.set(row.source_ref, fromJob(row.source_ref, row));
  }
  return found;
}

/**
 * The print status of a kit's orders, in the order asked, each ref once. Null
 * when anything could not be read: the kit treats "unknown" as a lost order, so
 * that answer is only for a ref that was read and is not there.
 */
export async function readOrderStatuses(
  sourceKit: string,
  vendorId: string,
  sourceRefs: string[],
): Promise<OrderPrintStatus[] | null> {
  // Expires overdue jobs first, so a booth nobody polls still reports failed.
  await sweepVendorJobs(vendorId);
  const refs = [...new Set(sourceRefs)];
  const owner = { sourceKit, vendorId };
  try {
    const supabase = await createServiceClient();
    const batches = await readBatches(supabase, owner, refs);
    const jobs = await readJobs(supabase, owner, refs);
    return refs.map(
      (ref) =>
        batches.get(ref) ??
        jobs.get(ref) ?? {
          source_ref: ref,
          status: "unknown",
          attempt_at: null,
          failure_reason: null,
        },
    );
  } catch (err) {
    console.error(
      "readOrderStatuses failed",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}
