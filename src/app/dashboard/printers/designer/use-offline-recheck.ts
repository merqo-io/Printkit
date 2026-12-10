import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const RECHECK_MS = 15_000;
/** A fast refresh would flash the spinner too briefly to read as feedback. */
const MIN_CHECKING_MS = 600;

/**
 * The printer's online state is computed on the server, so an offline printer
 * that comes back is only noticed by asking the server again. Polls while the
 * tab is visible and stops when the printer is online or the page unmounts.
 * The manual check runs in a transition and reports as checking for at least
 * MIN_CHECKING_MS, so the button visibly acknowledges the tap.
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
  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, RECHECK_MS);
    return () => clearInterval(timer);
  }, [offline, router]);
  const recheck = () => {
    clearTimeout(holdTimer.current);
    setHeld(true);
    holdTimer.current = setTimeout(() => setHeld(false), MIN_CHECKING_MS);
    startTransition(() => router.refresh());
  };
  return { recheck, checking: pending || held };
}
