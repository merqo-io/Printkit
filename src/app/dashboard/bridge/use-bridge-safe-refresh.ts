import { useCallback, useEffect, useRef } from "react";
import { useBridge } from "./bridge-context";
import { checkSession } from "./bridge-helpers";

/**
 * Runs a page refresh only when it cannot cost the printer connection. While
 * this tab holds a Bluetooth printer (paused included), the session and terms
 * are confirmed first: a refresh that redirects to /login or /legal/accept
 * unmounts the dashboard layout and drops the connection.
 */
export function useBridgeSafeRefresh(): (
  refresh: () => void,
) => void | Promise<void> {
  const { state } = useBridge();
  const bridgeState = useRef(state);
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

  return useCallback((refresh) => {
    if (bridgeState.current !== "connected") {
      refresh();
      return;
    }
    return checkSession({ gate: true }).then((session) => {
      if (session === "ok" && mounted.current) refresh();
    });
  }, []);
}
