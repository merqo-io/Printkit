import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { usePolling } from "@merqo/ui";
import { useBridgeSafeRefresh } from "../../bridge/use-bridge-safe-refresh";

const RECHECK_MS = 15_000;
/** A fast refresh would flash the spinner too briefly to read as feedback. */
const MIN_CHECKING_MS = 600;

/**
 * The printer's online state is computed on the server, so an offline printer
 * that comes back is only noticed by asking the server again. Polls while the
 * tab is visible and stops when the printer is online or the page unmounts.
 * The manual check runs in a transition and reports as checking for at least
 * MIN_CHECKING_MS, so the button visibly acknowledges the tap. Both go through
 * `useBridgeSafeRefresh`, so neither can cost a tab its printer.
 */
export function useOfflineRecheck(offline: boolean): {
  recheck: () => void;
  checking: boolean;
} {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [held, setHeld] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(holdTimer.current), []);
  const safeRefresh = useBridgeSafeRefresh();
  usePolling(() => safeRefresh(() => router.refresh()), {
    intervalMs: RECHECK_MS,
    enabled: offline,
  });
  const recheck = () => {
    clearTimeout(holdTimer.current);
    setHeld(true);
    holdTimer.current = setTimeout(() => setHeld(false), MIN_CHECKING_MS);
    // The outer transition covers the probe, the inner one the refresh after it.
    startTransition(() =>
      safeRefresh(() => startTransition(() => router.refresh())),
    );
  };
  return { recheck, checking: pending || held };
}
