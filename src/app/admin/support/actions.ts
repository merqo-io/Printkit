"use server";

import type { ActionResult } from "@merqo/ui/kit-api";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/access";
import { runAdminAction } from "@/lib/admin/runner";
import {
  cancelJob,
  dispatchReprint,
  findCancellable,
  findReprintable,
  requeueJob,
} from "@/lib/admin/support-actions";
import { uuidSchema } from "@/lib/schemas";

// The runner refuses a blank reason, so a wrong type becomes one.
const reasonSchema = z.string().catch("");
const UNKNOWN_JOB: ActionResult = {
  success: false,
  error: "Print job not found.",
};

// Only after a success: a refresh can remove the row, and its dialog with the
// reason for a refusal.
function refreshed(result: ActionResult): ActionResult {
  if (result.success) revalidatePath("/admin/support");
  return result;
}

export async function reprintJobAction(
  jobId: string,
  reason?: string,
): Promise<ActionResult> {
  await requireAdmin();
  const id = uuidSchema.safeParse(jobId);
  if (!id.success) return UNKNOWN_JOB;
  const found = await findReprintable(id.data);
  if (!found.success) return found;
  const result = await runAdminAction(
    "printkit.job.reprint",
    {
      targetId: id.data,
      reason: reasonSchema.parse(reason),
      detail: { vendorId: found.vendorId, from: found.status },
    },
    () => requeueJob(found.vendorId, id.data),
  );
  if (result.success) dispatchReprint(id.data);
  return refreshed(result);
}

export async function cancelJobAction(
  jobId: string,
  reason?: string,
): Promise<ActionResult> {
  await requireAdmin();
  const id = uuidSchema.safeParse(jobId);
  if (!id.success) return UNKNOWN_JOB;
  const found = await findCancellable(id.data);
  if (!found.success) return found;
  return refreshed(
    await runAdminAction(
      "printkit.job.cancel",
      {
        targetId: id.data,
        reason: reasonSchema.parse(reason),
        detail: { vendorId: found.vendorId, from: found.status },
      },
      () => cancelJob(found.vendorId, id.data),
    ),
  );
}
