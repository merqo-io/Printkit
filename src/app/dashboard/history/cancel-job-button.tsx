"use client";

import { useAsyncAction } from "@merqo/ui";
import { toast } from "sonner";
import { Button } from "@merqo/ui/primitives";
import { cancelQueuedJob } from "./actions";

export function CancelJobButton({ jobId }: { jobId: string }) {
  const { pending, run } = useAsyncAction((fn: () => Promise<void>) => fn());

  const cancel = () =>
    run(async () => {
      const result = await cancelQueuedJob(jobId);
      if (result.success) toast.success("Label cancelled.");
      else toast.error(result.error);
    }).catch(() =>
      toast.error("Could not cancel the label. Please try again."),
    );

  return (
    <Button
      size="sm"
      variant="outline"
      className="min-h-11"
      onClick={cancel}
      disabled={pending}
    >
      {pending ? "Cancelling…" : "Cancel"}
    </Button>
  );
}
