"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { usePolling } from "@merqo/ui";
import { useBridgeSafeRefresh } from "./bridge/use-bridge-safe-refresh";

const INTERVAL_MS = 60_000;

/**
 * Re-runs the page's server render so printer state and job status do not go
 * stale. Refreshes when the tab regains focus and on every interval while
 * visible; a hidden tab never refreshes. The page has only just rendered on
 * mount, so the polling hook's immediate first tick is skipped.
 *
 * While this tab holds a Bluetooth printer, `useBridgeSafeRefresh` decides
 * whether the refresh may run.
 */
export function AutoRefresh({
  intervalMs = INTERVAL_MS,
}: {
  intervalMs?: number;
}) {
  const router = useRouter();
  const safeRefresh = useBridgeSafeRefresh();
  const firstTickDone = useRef(false);

  usePolling(
    () => {
      if (!firstTickDone.current) {
        firstTickDone.current = true;
        return;
      }
      return safeRefresh(() => router.refresh());
    },
    { intervalMs, enabled: true, refetchOnFocus: true },
  );

  return null;
}
