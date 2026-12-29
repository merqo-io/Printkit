import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import type { PrintJobStatus } from "@/lib/print-jobs";
import { createServerClient } from "@/lib/supabase/server";
import { sweepUnroutedJobs } from "@/lib/job-dispatch";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";
import { failedLabels } from "@/lib/failed-labels";

/**
 * `print_jobs.status`/`job_type` come back as plain `string` from the
 * generated `Database` type (Postgres CHECK constraints don't reflect as
 * TS literal unions) — this narrows them to the real literal types at the
 * one read boundary every dashboard page goes through, instead of every
 * caller re-deriving/re-casting it.
 */
export type PrintJob = Omit<
  Database["printkit"]["Tables"]["print_jobs"]["Row"],
  "status" | "job_type"
> & {
  status: PrintJobStatus;
  job_type: "label" | "receipt";
  print_locations: { label: string } | null;
};

/**
 * Vendor's own job history, newest first, with each row's booth label
 * embedded via the location_id FK — relies on print_jobs' RLS policy
 * (vendor reads only their own rows) as the real authorization boundary;
 * the explicit .eq("vendor_id", ...) here is defense in depth, not the
 * sole guard.
 */
export async function listPrintJobs(
  supabase: SupabaseClient<Database, "printkit">,
  vendorId: string,
  limit = 50,
): Promise<PrintJob[]> {
  const { data, error } = await supabase
    .from("print_jobs")
    .select("*, print_locations(label)")
    .eq("vendor_id", vendorId)
    .neq("source_kit", BENCH_SOURCE_KIT)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("listPrintJobs failed", error.message);
    return [];
  }
  return (data ?? []) as PrintJob[];
}

/**
 * Count of the vendor's queued jobs that never resolved to a print
 * location — surfaced on the Overview page as a callout pointing at History.
 * Expired ones are failed first so the callout never counts jobs that are
 * already past help.
 */
export async function countUnroutedJobs(vendorId: string): Promise<number> {
  await sweepUnroutedJobs(vendorId);
  const supabase = await createServerClient();
  const { count, error } = await supabase
    .from("print_jobs")
    .select("id", { count: "exact", head: true })
    .eq("vendor_id", vendorId)
    .is("location_id", null)
    .eq("status", "queued");

  if (error) {
    console.error("countUnroutedJobs failed", error.message);
    return 0;
  }
  return count ?? 0;
}

/**
 * The `or` filter for labels that entered the queue in the last 24 hours. There
 * is no failure time column, so the window applies to a label's creation or
 * latest requeue. Shared so the Overview count and "Reprint all failed" cover
 * the same labels.
 */
export function recentlyQueuedFilter(): string {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  return `created_at.gte.${since},requeued_at.gte.${since}`;
}

/**
 * Count of the vendor's labels that did not print in the last 24 hours, for the
 * Overview notice.
 */
export async function countFailedJobs(vendorId: string): Promise<number> {
  const supabase = await createServerClient();
  const { count, error } = await failedLabels(
    supabase
      .from("print_jobs")
      .select("id", { count: "exact", head: true })
      .eq("vendor_id", vendorId),
  ).or(recentlyQueuedFilter());

  if (error) {
    console.error("countFailedJobs failed", error.message);
    return 0;
  }
  return count ?? 0;
}

/** Whether the vendor has ever had a label print; drives the first-run steps. */
export async function hasPrintedJob(vendorId: string): Promise<boolean> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("print_jobs")
    .select("id")
    .eq("vendor_id", vendorId)
    .eq("status", "printed")
    .neq("source_kit", BENCH_SOURCE_KIT)
    .limit(1);

  if (error) {
    console.error("hasPrintedJob failed", error.message);
    return false;
  }
  return (data ?? []).length > 0;
}
