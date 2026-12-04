"use client";

import { Button } from "@merqo/ui/primitives";
import { useBridge } from "./bridge-provider";

/**
 * Header status for the dashboard-wide connection. Hidden until a printer has
 * been connected, so vendors on cloud printers never see it.
 */
export function BridgeHeaderStatus() {
  const { support, state, booth, lastBooth, connect } = useBridge();
  if (support !== "supported") return null;

  const reconnectTarget = booth ?? lastBooth;

  let text: string | null = null;
  let action: string | null = null;
  if (state === "connecting") {
    text = "Connecting printer…";
  } else if (state === "connected") {
    text = booth?.label
      ? `Printer connected: ${booth.label}`
      : "Printer connected";
  } else if (state === "lost" || state === "error") {
    text = "Printer disconnected";
    action = "Reconnect";
  } else if (lastBooth) {
    text = lastBooth.label
      ? `Printer not connected: ${lastBooth.label}`
      : "Printer not connected";
    action = "Reconnect printer";
  }
  if (!text) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-3 border-b px-5 py-1.5 text-sm"
    >
      <span
        className={
          state === "connected" ? "text-success-text font-medium" : undefined
        }
      >
        {text}
      </span>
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
