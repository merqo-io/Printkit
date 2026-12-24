"use client";

import { useCallback, useRef, type RefObject } from "react";
import { toast } from "sonner";
import type { NiimbotBluetoothClient } from "@mmote/niimbluelib";
import { saveResult } from "./bridge-helpers";
import { DRY_RUN, printClaimed, tryClaim } from "./bridge-jobs";
import type {
  BridgeProblem,
  DryRunLabel,
  PauseCause,
  Refusal,
} from "./bridge-context";

type Options = {
  clientRef: RefObject<NiimbotBluetoothClient | typeof DRY_RUN | null>;
  locationRef: RefObject<string | null>;
  pausedRef: RefObject<boolean>;
  /** Moves on each time the connection is dropped. */
  generationRef: RefObject<number>;
  enqueue: (task: (isCurrent: () => boolean) => Promise<void>) => void;
  refuse: (reason: Refusal["reason"]) => void;
  pause: (cause: PauseCause) => void;
  preview: (entry: DryRunLabel) => void;
  setProblem: (problem: BridgeProblem) => void;
};

// A job claimed for a connection that has since gone would otherwise sit in
// `sent` until it times out. Only for jobs that never started printing.
async function abandon(jobId: string, sentAt: string): Promise<void> {
  try {
    await saveResult(jobId, "failed", sentAt);
  } catch (err) {
    console.error("Abandoned job could not be reported", err);
  }
}

/**
 * Returns the trigger that claims and prints until the queue is empty. It takes
 * no job id: the claim picks the oldest job, so events only say "look for work".
 */
export function usePrintDrain({
  clientRef,
  locationRef,
  pausedRef,
  generationRef,
  enqueue,
  refuse,
  pause,
  preview,
  setProblem,
}: Options): () => void {
  // The generation being drained, so a drain left over from a dropped
  // connection cannot swallow the next connection's triggers.
  const drainingRef = useRef<number | null>(null);
  // Set by a trigger during a drain: its job may postdate the last claim.
  const rerunRef = useRef(false);

  // Anything but a claim or an empty queue is dealt with here and ends the drain.
  const claimNext = useCallback(
    async (isCurrent: () => boolean, locationId: string) => {
      const claim = await tryClaim(locationId);
      if (typeof claim === "string") {
        if (claim === "signed-out" && isCurrent()) setProblem("signed-out");
        return "stop";
      }
      if (claim.ok) return claim;
      const { reason } = claim;
      if (reason === "empty") return "empty";
      if (isCurrent() && (reason === "refused" || reason === "not-yours"))
        refuse(reason);
      return "stop";
    },
    [refuse, setProblem],
  );

  // "next" says the queue may hold another label this connection can print.
  const printNext = useCallback(
    async (isCurrent: () => boolean): Promise<"next" | "empty" | "stop"> => {
      const client = clientRef.current;
      const locationId = locationRef.current;
      if (!client || !locationId || pausedRef.current || !isCurrent())
        return "stop";
      const claim = await claimNext(isCurrent, locationId);
      if (typeof claim === "string") return claim;
      const result = isCurrent()
        ? await printClaimed(client, claim.jobId, isCurrent, preview)
        : null;
      if (result === null) {
        await abandon(claim.jobId, claim.sentAt);
        return "stop";
      }
      // Whatever broke this label would likely break the waiting ones too.
      if (result !== "printed" && isCurrent()) pause(result);
      // A failed acknowledgement must not turn a physically printed label into a failure.
      try {
        await saveResult(
          claim.jobId,
          result === "printed" ? "printed" : "failed",
          claim.sentAt,
        );
      } catch (err) {
        console.error("Print result could not be saved", err);
        toast.error(
          "Print status could not be saved. Check the label before reprinting.",
        );
      }
      // Read again: the vendor may have pressed Resume while this was saving.
      return isCurrent() && !pausedRef.current ? "next" : "stop";
    },
    [claimNext, clientRef, locationRef, pausedRef, pause, preview],
  );

  return useCallback(() => {
    if (!clientRef.current) return;
    const generation = generationRef.current;
    if (drainingRef.current === generation) {
      rerunRef.current = true;
      return;
    }
    drainingRef.current = generation;
    // One queued task per label, so a test print can go between two of them.
    const step = () =>
      enqueue(async (isCurrent) => {
        let more = false;
        try {
          rerunRef.current = false;
          const outcome = await printNext(isCurrent);
          // A dropped connection's late task must leave the flags alone.
          more =
            isCurrent() &&
            (outcome === "next" || (outcome === "empty" && rerunRef.current));
        } finally {
          // Cleared in the same tick as the last check, so no trigger falls between.
          if (more) step();
          else if (drainingRef.current === generation)
            drainingRef.current = null;
        }
      });
    step();
  }, [clientRef, generationRef, printNext, enqueue]);
}
