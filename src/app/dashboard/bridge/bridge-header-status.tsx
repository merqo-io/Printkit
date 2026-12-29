"use client";

import { useRef } from "react";
import { Button } from "@merqo/ui/primitives";
import { useBridge, type BridgeContextValue } from "./bridge-provider";
import { BridgeNotice } from "./bridge-notice";
import { BridgeRefusal } from "./bridge-refusal";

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
  const { support, state, booth, lastBooth, problem, refusal, retry } = bridge;
  const barRef = useRef<HTMLDivElement>(null);
  if (support !== "supported") return null;

  const copy = statusCopy(bridge);
  if (!copy && !refusal) return null;

  return (
    <div
      ref={barRef}
      tabIndex={-1}
      className="flex flex-wrap items-center justify-center gap-3 border-b px-5 py-1.5 text-sm"
    >
      <div
        role="status"
        className="flex flex-wrap items-center justify-center gap-3"
      >
        {!copy && <BridgeRefusal />}
        {copy && !problem && (
          <span
            className={
              state === "connected"
                ? "text-success-text font-medium"
                : undefined
            }
          >
            {copy.text}
          </span>
        )}
        {copy?.action && (booth ?? lastBooth) && (
          <Button size="sm" variant="outline" onClick={retry}>
            {copy.action}
          </Button>
        )}
      </div>
      <BridgeNotice announce focusAfterResume={barRef} />
    </div>
  );
}
