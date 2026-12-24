"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { usePolling } from "@merqo/ui";
import { useBridge } from "./bridge/bridge-context";
import { checkSession } from "./bridge/bridge-helpers";

const INTERVAL_MS = 60_000;

/**
 * Re-runs the page's server render so printer state and job status do not go
 * stale. Refreshes when the tab regains focus and on every interval while
 * visible; a hidden tab never refreshes. The page has only just rendered on
 * mount, so the polling hook's immediate first tick is skipped.
 *
 * While this tab holds a Bluetooth printer, it refreshes only once the session
 * and terms are confirmed: a refresh that redirects to /login or /legal/accept
 * unmounts the dashboard layout and drops the connection.
 */
export function AutoRefresh({
  intervalMs = INTERVAL_MS,
}: {
  intervalMs?: number;
}) {
  const router = useRouter();
  const { state } = useBridge();
  const bridgeState = useRef(state);
  const firstTickDone = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    bridgeState.current = state;
  }, [state]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  usePolling(
    () => {
      if (!firstTickDone.current) {
        firstTickDone.current = true;
        return;
      }
      // A paused bridge stays "connected", so it is covered too.
      if (bridgeState.current !== "connected") {
        router.refresh();
        return;
      }
      return checkSession({ gate: true }).then((session) => {
        if (session === "ok" && mounted.current) router.refresh();
      });
    },
    { intervalMs, enabled: true, refetchOnFocus: true },
  );

  return null;
}
