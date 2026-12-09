"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { usePolling } from "@merqo/ui";

const INTERVAL_MS = 60_000;

/**
 * Re-runs the page's server render so printer state and job status do not go
 * stale. Refreshes when the tab regains focus and every 60 s while visible;
 * a hidden tab never refreshes. The page has only just rendered on mount, so
 * the polling hook's immediate first tick is skipped.
 */
export function AutoRefresh({
  intervalMs = INTERVAL_MS,
}: {
  intervalMs?: number;
}) {
  const router = useRouter();
  const mounted = useRef(false);

  usePolling(
    () => {
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      router.refresh();
    },
    { intervalMs, enabled: true, refetchOnFocus: true },
  );

  return null;
}
