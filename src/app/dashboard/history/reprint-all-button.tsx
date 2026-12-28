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
import { LabelsUpgradeMessage } from "@/components/labels-upgrade-message";
import { JOB_EXPIRY_MS } from "@/lib/job-expiry";
import { reprintAllFailed } from "./actions";

const labelNoun = (n: number) => (n === 1 ? "label" : "labels");
const needsABooth = (n: number) =>
  `${n} ${labelNoun(n)} left out because ${n === 1 ? "it needs" : "they need"} a booth.`;

export function ReprintAllButton({
  count,
  remaining,
  needBooth,
  mayHavePrinted,
  offlineBooths,
}: {
  count: number;
  remaining: number;
  needBooth: number;
  mayHavePrinted: boolean;
  offlineBooths: string[];
}) {
  const { pending, run } = useAsyncAction((fn: () => Promise<void>) => fn());
  if (count === 0) return null;

  const confirm = () =>
    run(async () => {
      const result = await reprintAllFailed();
      if (result.success) {
        const parts = [
          result.requeued > 0
            ? `${result.requeued} ${labelNoun(result.requeued)} queued for reprint.`
            : "No labels were reprinted.",
        ];
        if (result.needBooth > 0) parts.push(needsABooth(result.needBooth));
        if (result.remaining > 0) {
          parts.push(`${result.remaining} more still to reprint.`);
        }
        toast.success(parts.join(" "));
      } else if ("upgradeUrl" in result) {
        toast.error(
          <LabelsUpgradeMessage
            message={result.error}
            upgradeUrl={result.upgradeUrl}
          />,
        );
      } else toast.error(result.error);
    }).catch(() =>
      toast.error("Could not reprint the labels. Please try again."),
    );

  return (
    <div className="mb-4">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" className="min-h-11" disabled={pending}>
            {pending ? "Reprinting…" : "Reprint all failed"}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Reprint {count} failed {labelNoun(count)}?
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2 wrap-anywhere">
              <span className="block">
                They go back in the queue in their original order. Labels of
                orders cancelled since then will print too.
              </span>
              {mayHavePrinted && (
                <span className="block">
                  Some may already have printed, or may still print, so
                  reprinting can make duplicates.
                </span>
              )}
              {offlineBooths.length > 0 && (
                <span className="block">
                  No printer is online at {offlineBooths.join(", ")}. Labels
                  that wait over {JOB_EXPIRY_MS / 60_000} minutes are dropped.
                </span>
              )}
              {remaining > 0 && (
                <span className="block">
                  This prints the oldest {count} first.
                </span>
              )}
              {needBooth > 0 && (
                <span className="block">{needsABooth(needBooth)}</span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not now</AlertDialogCancel>
            <AlertDialogAction onClick={confirm} disabled={pending}>
              Reprint {count} {labelNoun(count)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
