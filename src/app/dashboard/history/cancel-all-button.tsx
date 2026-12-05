"use client";

import { useAsyncAction } from "@merqo/ui";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
} from "@merqo/ui/primitives";
import { cancelAllQueuedJobs } from "./actions";

const labelNoun = (n: number) => (n === 1 ? "label" : "labels");

export function CancelAllButton({ count }: { count: number }) {
  const { pending, run } = useAsyncAction((fn: () => Promise<void>) => fn());
  if (count === 0) return null;

  const confirm = () =>
    run(async () => {
      const result = await cancelAllQueuedJobs();
      if (result.success) {
        toast.success(
          result.skipped > 0
            ? `${result.cancelled} cancelled, ${result.skipped} already sent.`
            : `${result.cancelled} ${labelNoun(result.cancelled)} cancelled.`,
        );
      } else toast.error(result.error);
    }).catch(() =>
      toast.error("Could not cancel the labels. Please try again."),
    );

  return (
    <div className="mb-4">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" className="min-h-11" disabled={pending}>
            Cancel all queued
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Cancel {count} waiting {labelNoun(count)}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {count} {labelNoun(count)} still waiting for a printer will be
              cancelled and will not print. You can print any of them again from
              History.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction onClick={confirm} disabled={pending}>
              Cancel {count} {labelNoun(count)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
