import { useEffect } from "react";
import { useRouter } from "next/navigation";

const RECHECK_MS = 15_000;

/**
 * The printer's online state is computed on the server, so an offline printer
 * that comes back is only noticed by asking the server again. Polls while the
 * tab is visible and stops when the printer is online or the page unmounts.
 */
export function useOfflineRecheck(offline: boolean): () => void {
  const router = useRouter();
  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, RECHECK_MS);
    return () => clearInterval(timer);
  }, [offline, router]);
  return () => router.refresh();
}
