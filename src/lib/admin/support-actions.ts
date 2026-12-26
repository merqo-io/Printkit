// The checks and writes behind the staff reprint and cancel. A job's payload is
// read only to see that it was not purged, and never leaves this module.
import type { ActionResult } from "@merqo/ui/kit-api";
import { realJobs } from "@/lib/admin/job-filters";
import { runAfterResponse } from "@/lib/after-response";
import { dispatchJobs } from "@/lib/job-dispatch";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { isPurged, requeueFailedJobs } from "@/lib/requeue";
import { createServiceClient } from "@/lib/supabase/server";
import { vendorHasLabelAccess } from "@/lib/vendor-entitlement";

type Job = { vendorId: string; status: string };
type Found = ({ success: true } & Job) | { success: false; error: string };

const refused = (error: string) => ({ success: false as const, error });

/** A real vendor's job; bench and test jobs are not found. */
async function findJob(jobId: string) {
  const service = await createServiceClient();
  const { data, error } = await realJobs(
    service
      .from("print_jobs")
      .select("vendor_id, status, location_id, payload")
      .eq("id", jobId),
  ).maybeSingle();
  if (error) {
    console.error("admin support: job read failed", error.message);
    return refused("Could not read the print job. Try again.");
  }
  if (!data) return refused("Print job not found.");
  return { success: true as const, service, job: data };
}

export async function findReprintable(jobId: string): Promise<Found> {
  const found = await findJob(jobId);
  if (!found.success) return found;
  const { service, job } = found;
  if (job.status !== "failed") {
    return refused("Only a failed print job can be reprinted.");
  }
  if (isPurged(job.payload)) {
    return refused("This print job is too old to reprint.");
  }
  // Receipts too: the vendor's own reprint asks for label access on every job.
  const access = await vendorHasLabelAccess(job.vendor_id);
  if (access === null) {
    return refused("Could not check the vendor's plan. Try again.");
  }
  if (!access) return refused("The vendor's plan does not include labels.");

  const fixBooth = "The vendor must fix the booth for this print job first.";
  if (!job.location_id) return refused(fixBooth);
  const { data: booth, error } = await service
    .from("print_locations")
    .select("id")
    .eq("id", job.location_id)
    .eq("vendor_id", job.vendor_id)
    .eq("active", true)
    .maybeSingle();
  if (error) {
    console.error("admin support: booth read failed", error.message);
    return refused("Could not check the booth. Try again.");
  }
  if (!booth) return refused(fixBooth);
  return { success: true, vendorId: job.vendor_id, status: job.status };
}

export async function findCancellable(jobId: string): Promise<Found> {
  const found = await findJob(jobId);
  if (!found.success) return found;
  const { job } = found;
  if (job.status !== "queued") {
    return refused("Only a waiting print job can be cancelled.");
  }
  return { success: true, vendorId: job.vendor_id, status: job.status };
}

export async function requeueJob(
  vendorId: string,
  jobId: string,
): Promise<ActionResult> {
  const outcome = await requeueFailedJobs(vendorId, [jobId]);
  if (!outcome) return refused("Could not reprint the print job. Try again.");
  if (outcome.jobIds.length === 0) {
    return refused("Someone else already moved this print job.");
  }
  return { success: true };
}

export function dispatchReprint(jobId: string): void {
  runAfterResponse("admin reprint: dispatch", () => dispatchJobs([jobId]));
}

export async function cancelJob(
  vendorId: string,
  jobId: string,
): Promise<ActionResult> {
  const result = await updatePrintJobStatus(jobId, "failed", "cancelled", {
    expectedStatus: "queued",
    vendorId,
  });
  // batch_unread comes after the write, so the job is cancelled.
  if (!result.ok && result.code === "not_updated") {
    return refused(
      "Not cancelled. The printer got this print job first, or it is no longer waiting.",
    );
  }
  return { success: true };
}
