"use client";

import { useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { AdminActionDialog } from "@merqo/ui";
import type { ActionResult } from "@merqo/ui/kit-api";
import { admin } from "@/lib/admin/manifest";
import { cancelJobAction, reprintJobAction } from "./actions";

const TRIGGER = "h-11 px-4";
const RECORDED = "Your reason is saved with this action in the activity log.";
// A timed-out send also fails as driver_error, with the maker maybe still holding the job.
const MAY_HAVE_PRINTED = ["device_reported_error", "driver_error"];

export function JobActions({
  jobId,
  order,
  status,
  failureReason,
}: {
  jobId: string;
  order: string | null;
  status: string;
  failureReason: string | null;
}) {
  const [, startTransition] = useTransition();

  function run(
    action: typeof reprintJobAction,
    reason: string | undefined,
    error: string,
  ): Promise<ActionResult> {
    return action(jobId, reason).catch((err: unknown) => {
      // Next's redirect and 404 errors belong to its boundaries.
      startTransition(() => unstable_rethrow(err));
      return { success: false as const, error };
    });
  }

  if (status === "failed") {
    return (
      <AdminActionDialog
        capability={admin.capabilities["printkit.job.reprint"]}
        className={TRIGGER}
        title={
          <span className="wrap-anywhere">
            {order ? `Reprint order ${order}?` : "Reprint this print job?"}
          </span>
        }
        description={`It goes back in the queue for the same booth. ${RECORDED}`}
        consequence={
          MAY_HAVE_PRINTED.includes(failureReason ?? "")
            ? "It may already have printed, or may still print, so reprinting can make a duplicate."
            : undefined
        }
        pendingLabel="Reprinting…"
        onAction={({ reason }) =>
          run(
            reprintJobAction,
            reason,
            "Could not reprint the print job. Try again.",
          )
        }
      />
    );
  }
  if (status === "queued") {
    return (
      <AdminActionDialog
        capability={admin.capabilities["printkit.job.cancel"]}
        className={TRIGGER}
        title={
          <span className="wrap-anywhere">
            {order
              ? `Cancel printing for order ${order}?`
              : "Cancel this print job?"}
          </span>
        }
        description={`It will not print. ${RECORDED}`}
        cancelLabel="Keep print job"
        pendingLabel="Cancelling…"
        onAction={({ reason }) =>
          run(
            cancelJobAction,
            reason,
            "Could not cancel the print job. Try again.",
          )
        }
      />
    );
  }
  if (status === "sent") {
    return (
      <p className="text-muted-foreground">
        No action: it may have printed. It becomes failed on its own if the
        printer never confirms.
      </p>
    );
  }
  return null;
}
