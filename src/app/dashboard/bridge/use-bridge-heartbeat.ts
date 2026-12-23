import { useEffect } from "react";
import { bridgeHeartbeat } from "./actions";
import { isSignedOut } from "./bridge-helpers";
import type { BridgeProblem } from "./bridge-provider";

// Well inside the 150 s online window in lib/printers.ts; each beat is two server-action invocations.
const HEARTBEAT_MS = 60_000;
// One or two missed beats is ordinary venue WiFi.
const UNREACHABLE_AFTER = 3;

/**
 * Reports a connected booth as alive every minute, and turns beats that fail
 * into the problem the vendor is shown. `locationId` is null while there is
 * nothing to report.
 */
export function useBridgeHeartbeat({
  locationId,
  isPaired,
  onBeat,
  setProblem,
}: {
  locationId: string | null;
  isPaired: () => boolean;
  onBeat: () => void;
  setProblem: (problem: BridgeProblem | null) => void;
}): void {
  useEffect(() => {
    if (!locationId) return;
    let stopped = false;
    let failures = 0;
    const beat = () => {
      bridgeHeartbeat(locationId, isPaired()).then(
        () => {
          if (stopped) return;
          failures = 0;
          setProblem(null);
        },
        async (err: unknown) => {
          console.error("Heartbeat failed", err);
          failures += 1;
          const signedOut = await isSignedOut();
          if (stopped) return;
          if (signedOut) setProblem("signed-out");
          else if (failures >= UNREACHABLE_AFTER) setProblem("unreachable");
        },
      );
      onBeat();
    };
    beat();
    // Not usePolling: a bridge tablet left with its screen off must keep
    // reporting online and printing, which a hidden-tab pause would stop.
    const timer = setInterval(beat, HEARTBEAT_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [locationId, isPaired, onBeat, setProblem]);
}
