import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

const RECHECK_MS = 15_000;

/**
 * The printer's online state is computed on the server, so an offline printer
 * that comes back is only noticed by asking the server again. Polls while the
 * tab is visible and stops when the printer is online or the page unmounts.
 * The manual check runs in a transition so the button can show it is in flight.
 */
export function useOfflineRecheck(offline: boolean): {
  recheck: () => void;
  checking: boolean;
} {
  const router = useRouter();
  const [checking, startTransition] = useTransition();
  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, RECHECK_MS);
    return () => clearInterval(timer);
  }, [offline, router]);
  return { recheck: () => startTransition(() => router.refresh()), checking };
}
