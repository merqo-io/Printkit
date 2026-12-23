"use client";

import { Button } from "@merqo/ui/primitives";
import { useBridge, type BridgeContextValue } from "./bridge-provider";
import { BridgeNotice } from "./bridge-notice";

function statusCopy({
  state,
  booth,
  lastBooth,
  error,
}: Pick<BridgeContextValue, "state" | "booth" | "lastBooth" | "error">): {
  text: string;
  action: string | null;
} | null {
  if (state === "connecting") {
    return { text: "Connecting printer…", action: null };
  }
  if (state === "connected") {
    const text = booth?.label
      ? `Printer connected: ${booth.label}`
      : "Printer connected";
    return { text, action: null };
  }
  if (state === "lost" || state === "error") {
    return { text: error ?? "Printer disconnected", action: "Reconnect" };
  }
  if (!lastBooth) return null;
  const text = lastBooth.label
    ? `Printer not connected: ${lastBooth.label}`
    : "Printer not connected";
  return { text, action: "Reconnect printer" };
}

/**
 * Header status for the dashboard-wide connection. Hidden until a printer has
 * been connected, so vendors on cloud printers never see it.
 */
export function BridgeHeaderStatus() {
  const bridge = useBridge();
  const { support, state, booth, lastBooth, connect, problem } = bridge;
  if (support !== "supported") return null;

  const reconnectTarget = booth ?? lastBooth;
  const copy = statusCopy(bridge);
  if (!copy) return null;
  const { text, action } = copy;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-3 border-b px-5 py-1.5 text-sm"
    >
      {!problem && (
        <span
          className={
            state === "connected" ? "text-success-text font-medium" : undefined
          }
        >
          {text}
        </span>
      )}
      <BridgeNotice />
      {action && reconnectTarget && (
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            connect(reconnectTarget.locationId, reconnectTarget.label)
          }
        >
          {action}
        </Button>
      )}
    </div>
  );
}
