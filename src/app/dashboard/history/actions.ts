"use server";
import { revalidatePath } from "next/cache";
import { getVendorSession } from "@/lib/vendor-session";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { dispatchJob, dispatchJobs } from "@/lib/job-dispatch";
import { runAfterResponse } from "@/lib/after-response";
import { saveLocationAlias } from "@/lib/print-locations";
import {
  LABELS_UPGRADE_MESSAGE,
  vendorHasLabelAccess,
} from "@/lib/vendor-entitlement";
// eslint-disable-next-line no-restricted-imports -- RLS has no client policy for this write; the caller is verified first
import { createServiceClient } from "@/lib/supabase/server";
import type { ActionResult } from "@merqo/ui/kit-api";
import { merqoUpgradeUrl } from "@/lib/upgrade-url";
import { z } from "zod";
import { uuidSchema } from "@/lib/schemas";
import { requeueFailedJobs } from "@/lib/requeue";
import { selectReprintable } from "@/lib/reprint-all";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

/**
 * The session-scoped read enforces vendor RLS. Only failed or printed jobs may
 * be requeued; comparing status and attempt prevents stale concurrent reprints.
 * Audit failure must not disguise a successful requeue as a failed request.
 */
export type ReprintResult =
  ActionResult | { success: false; error: string; upgradeUrl: string };

export async function reprintJob(input: string): Promise<ReprintResult> {
  const parsedId = uuidSchema.safeParse(input);
  if (!parsedId.success) return { success: false, error: "Unknown job" };
  const jobId = parsedId.data;
  const { supabase, user } = await getVendorSession();
  const service = await createServiceClient();

  const { data: job } = await supabase
    .from("print_jobs")
    .select("status, sent_at, requeued_at, payload")
    .eq("id", jobId)
    .eq("vendor_id", user.id)
    .maybeSingle();

  if (!job) return { success: false, error: "Print job not found" };
  if (job.status !== "failed" && job.status !== "printed") {
    return {
      success: false,
      error: "Only a failed or already-printed job can be reprinted",
    };
  }

  // The retention purge empties the payload after 90 days; requeueing would
  // print a blank label.
  const payload = job.payload;
  if (
    payload !== null &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    Object.keys(payload).length === 0
  ) {
    return {
      success: false,
      error: "This label is older than 90 days and can no longer be reprinted",
    };
  }

  // A requeue prints again, so a lapsed vendor must not reprint old jobs.
  const access = await vendorHasLabelAccess(user.id);
  if (access === null) {
    return { success: false, error: "Could not reprint the job" };
  }
  if (!access) {
    return {
      success: false,
      error: LABELS_UPGRADE_MESSAGE,
      upgradeUrl: merqoUpgradeUrl(),
    };
  }

  const result = await updatePrintJobStatus(jobId, "queued", undefined, {
    expectedStatus: job.status,
    sentAt: job.sent_at,
    requeuedAt: job.requeued_at,
  });
  if (!result.ok) return { success: false, error: result.error };

  runAfterResponse("reprintJob: dispatchJob", () => dispatchJob(jobId));

  try {
    const { error: auditError } = await service.from("admin_audit").insert({
      admin_id: user.id,
      action: "manual_reprint_triggered",
      target_id: jobId,
      detail: null,
    });
    if (auditError)
      console.error(
        "reprintJob: admin_audit insert failed",
        auditError.message,
      );
  } catch (error) {
    console.error("reprintJob: admin_audit insert rejected", error);
  }

  revalidatePath("/dashboard/history");
  return { success: true };
}

export type ReprintAllResult =
  | { success: true; requeued: number; needBooth: number; remaining: number }
  | Extract<ReprintResult, { success: false }>;

const REPRINT_ALL_FAILED = "Could not reprint the labels";

/**
 * Takes no ids: the selection is recomputed here, so a client can never choose
 * what gets requeued. A second press finds nothing failed, because the write is
 * conditional on status 'failed'.
 */
export async function reprintAllFailed(): Promise<ReprintAllResult> {
  const { supabase, user } = await getVendorSession();
  const selection = await selectReprintable(supabase, user.id);
  if (!selection) return { success: false, error: REPRINT_ALL_FAILED };
  const { ids, needBooth, remaining } = selection;
  if (ids.length === 0) {
    return { success: true, requeued: 0, needBooth, remaining };
  }

  const access = await vendorHasLabelAccess(user.id);
  if (access === null) return { success: false, error: REPRINT_ALL_FAILED };
  if (!access) {
    return {
      success: false,
      error: LABELS_UPGRADE_MESSAGE,
      upgradeUrl: merqoUpgradeUrl(),
    };
  }

  const outcome = await requeueFailedJobs(user.id, ids);
  if (!outcome) return { success: false, error: REPRINT_ALL_FAILED };
  // The write returns rows in no particular order; keep the oldest first.
  const written = new Set(outcome.jobIds);
  const requeued = ids.filter((id) => written.has(id));

  if (requeued.length > 0) {
    runAfterResponse("reprintAllFailed: dispatch", () =>
      dispatchJobs(requeued),
    );
    try {
      const service = await createServiceClient();
      const { error: auditError } = await service.from("admin_audit").insert({
        admin_id: user.id,
        action: "manual_reprint_all",
        target_id: null,
        detail: { count: requeued.length, ids: requeued },
      });
      if (auditError)
        console.error(
          "reprintAllFailed: admin_audit insert failed",
          auditError.message,
        );
    } catch (error) {
      console.error("reprintAllFailed: admin_audit insert rejected", error);
    }
  }

  revalidatePath("/dashboard/history");
  revalidatePath("/dashboard");
  return { success: true, requeued: requeued.length, needBooth, remaining };
}

const ALREADY_SENT = "This label was already sent to the printer";

/**
 * The write is conditional on status 'queued', so a printer claiming the job
 * at the same moment wins and the cancel is refused.
 */
export async function cancelQueuedJob(input: string): Promise<ActionResult> {
  const parsedId = uuidSchema.safeParse(input);
  if (!parsedId.success) return { success: false, error: "Unknown job" };
  const jobId = parsedId.data;
  const { supabase, user } = await getVendorSession();

  const { data: job } = await supabase
    .from("print_jobs")
    .select("status")
    .eq("id", jobId)
    .eq("vendor_id", user.id)
    .maybeSingle();

  if (!job) return { success: false, error: "Print job not found" };
  if (job.status !== "queued") {
    return { success: false, error: "Only a waiting label can be cancelled" };
  }

  const result = await updatePrintJobStatus(jobId, "failed", "cancelled", {
    expectedStatus: "queued",
    vendorId: user.id,
  });
  if (!result.ok && result.code === "not_updated") {
    return { success: false, error: ALREADY_SENT };
  }

  revalidatePath("/dashboard/history");
  return { success: true };
}

export type CancelAllResult =
  | { success: true; cancelled: number; skipped: number }
  | { success: false; error: string };

export async function cancelAllQueuedJobs(): Promise<CancelAllResult> {
  const { supabase, user } = await getVendorSession();
  const { data: jobs, error } = await supabase
    .from("print_jobs")
    .select("id")
    .eq("vendor_id", user.id)
    .eq("status", "queued")
    // A staff member's bench prints are not their vendor queue.
    .neq("source_kit", BENCH_SOURCE_KIT);
  if (error || !jobs) {
    return { success: false, error: "Could not cancel the waiting labels" };
  }

  let cancelled = 0;
  let skipped = 0;
  for (const { id } of jobs) {
    const result = await updatePrintJobStatus(id, "failed", "cancelled", {
      expectedStatus: "queued",
      vendorId: user.id,
    });
    if (!result.ok && result.code === "not_updated") skipped += 1;
    else cancelled += 1;
  }
  if (skipped > 0) {
    console.warn("cancelAllQueuedJobs skipped jobs already claimed", skipped);
  }

  revalidatePath("/dashboard/history");
  return { success: true, cancelled, skipped };
}

/**
 * Assigns only an unrouted queued job. The service write checks vendor ownership
 * and the current routing state atomically because authenticated clients cannot
 * update print_jobs. The destination must also belong to the acting vendor.
 */
export async function assignPrintLocation(
  jobIdInput: string,
  locationIdInput: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ids = z
    .object({ jobId: uuidSchema, locationId: uuidSchema })
    .safeParse({ jobId: jobIdInput, locationId: locationIdInput });
  if (!ids.success) return { ok: false, error: "Unknown job or booth." };
  const { jobId, locationId } = ids.data;
  const { user } = await getVendorSession();
  const service = await createServiceClient();

  const { data: location } = await service
    .from("print_locations")
    .select("id")
    .eq("id", locationId)
    .eq("vendor_id", user.id)
    .eq("active", true)
    .maybeSingle();

  if (!location) {
    return { ok: false, error: "That booth doesn't belong to your account." };
  }

  // Shared by every job this choice moves, so their creation order still
  // decides which label prints first.
  const requeuedAt = new Date().toISOString();
  const { data: assigned, error } = await service
    .from("print_jobs")
    .update({
      location_id: locationId,
      requeued_at: requeuedAt,
    })
    .eq("id", jobId)
    .eq("vendor_id", user.id)
    .eq("status", "queued")
    .is("location_id", null)
    .select("id, source_kit, location_ref")
    .maybeSingle();

  if (error) {
    console.error("assignPrintLocation failed", error.message);
    return { ok: false, error: "Could not assign a booth to this job." };
  }

  if (!assigned) {
    return { ok: false, error: "This job is no longer waiting for a booth." };
  }

  const moved = assigned.location_ref
    ? await learnBooth({
        vendorId: user.id,
        sourceKit: assigned.source_kit,
        locationRef: assigned.location_ref,
        locationId,
        requeuedAt,
      })
    : [];
  runAfterResponse("assignPrintLocation: dispatch", () =>
    dispatchJobs([jobId, ...moved]),
  );

  revalidatePath("/dashboard/history");
  return { ok: true };
}

/**
 * Remembers the vendor's choice for this booth and moves its other waiting
 * jobs too. Best effort: the chosen job is already assigned, so a failure here
 * only means the vendor is asked again, never that the assignment is lost.
 * Returns the ids of the jobs it moved.
 */
async function learnBooth({
  vendorId,
  sourceKit,
  locationRef,
  locationId,
  requeuedAt,
}: {
  vendorId: string;
  sourceKit: string;
  locationRef: string;
  locationId: string;
  requeuedAt: string;
}): Promise<string[]> {
  try {
    const saved = await saveLocationAlias({
      vendorId,
      sourceKit,
      externalRef: locationRef,
      locationId,
    });
    if (!saved) return [];

    const service = await createServiceClient();
    const { data: moved, error } = await service
      .from("print_jobs")
      .update({ location_id: locationId, requeued_at: requeuedAt })
      .eq("vendor_id", vendorId)
      .eq("source_kit", sourceKit)
      .eq("location_ref", locationRef)
      .eq("status", "queued")
      .is("location_id", null)
      .select("id");
    if (error) {
      console.error("assignPrintLocation: reroute failed", error.message);
      return [];
    }
    return (moved ?? []).map((row) => row.id);
  } catch (err) {
    console.error("assignPrintLocation: reroute failed", err);
    return [];
  }
}
