import { useCallback, useEffect, useRef } from "react";
import { bridgeHeartbeat, type BridgeBeat } from "./actions";
import { checkSession } from "./bridge-helpers";
import type { BridgeProblem } from "./bridge-context";

// Well inside the 150 s online window in lib/printers.ts; each beat is two server-action invocations.
const HEARTBEAT_MS = 60_000;
// One or two missed beats is ordinary venue WiFi.
const UNREACHABLE_AFTER = 3;

// The action is only called with a session known to be good: signed out, it
// can be redirected to /login and take the Bluetooth connection with it.
async function sendBeat(
  locationId: string,
  isPaired: () => boolean,
): Promise<BridgeBeat | "signed-out"> {
  const session = await checkSession();
  if (session === "signed-out") return "signed-out";
  if (session !== "ok") return "unavailable";
  try {
    // Read after the probe: printing may have paused while it was slow.
    return await bridgeHeartbeat(locationId, isPaired());
  } catch (err) {
    console.error("Heartbeat failed", err);
    return "unavailable";
  }
}

/**
 * Reports a connected booth as alive every minute, and turns the answers into
 * what the vendor is shown. `locationId` is null while there is nothing to
 * report. Returns a trigger for a beat ahead of the next one.
 */
export function useBridgeHeartbeat({
  locationId,
  isPaired,
  onBeat,
  onRefused,
  setProblem,
}: {
  locationId: string | null;
  isPaired: () => boolean;
  onBeat: () => void;
  onRefused: (reason: "refused" | "not-yours") => void;
  setProblem: (problem: BridgeProblem | null) => void;
}): () => void {
  const beatRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (!locationId) return;
    let stopped = false;
    let failures = 0;
    const beat = async () => {
      const outcome = await sendBeat(locationId, isPaired);
      if (stopped) return;
      if (outcome === "signed-out") {
        setProblem("signed-out");
      } else if (outcome === "refused" || outcome === "not-yours") {
        onRefused(outcome);
      } else {
        if (outcome === "ok") {
          failures = 0;
          setProblem(null);
        } else {
          failures += 1;
          if (failures >= UNREACHABLE_AFTER) setProblem("unreachable");
        }
        onBeat();
      }
    };
    beatRef.current = beat;
    void beat();
    // Not usePolling: a bridge tablet left with its screen off must keep
    // reporting online and printing, which a hidden-tab pause would stop.
    const timer = setInterval(() => void beat(), HEARTBEAT_MS);
    return () => {
      stopped = true;
      beatRef.current = null;
      clearInterval(timer);
    };
  }, [locationId, isPaired, onBeat, onRefused, setProblem]);

  return useCallback(() => void beatRef.current?.(), []);
}
