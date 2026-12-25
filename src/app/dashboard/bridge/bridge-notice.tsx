"use client";

import type { RefObject } from "react";
import { Button } from "@merqo/ui/primitives";
import { useBridge } from "./bridge-provider";
import type { PauseCause } from "./bridge-context";
import { SIGNED_OUT_MESSAGE } from "./bridge-messages";

const PAUSE_MESSAGE: Record<PauseCause, string> = {
  printer:
    "Printing paused after a label failed. Check the printer, then press Resume. Waiting labels are kept for 30 minutes.",
  download:
    "Printing paused because a label could not be downloaded. Check the internet connection, then press Resume. Waiting labels are kept for 30 minutes.",
  draw: "Printing paused because a label could not be drawn. Press Resume to carry on. Waiting labels are kept for 30 minutes.",
};

/**
 * What a connected tab has to own up to: it cannot reach PrintKit, or it has
 * stopped after a failed label. Shown wherever the connection state is shown,
 * but announced by one of them only, so it is not read out twice.
 */
export function BridgeNotice({
  announce = false,
  focusAfterResume,
}: {
  announce?: boolean;
  /** Takes focus when the Resume button goes away. */
  focusAfterResume: RefObject<HTMLElement | null>;
}) {
  const { pauseCause, problem, resume } = useBridge();
  if (!pauseCause && !problem) return null;

  return (
    <div
      role={announce ? "alert" : undefined}
      className="flex basis-full flex-wrap items-center gap-3"
    >
      {problem === "signed-out" && (
        <p className="text-destructive text-sm font-medium">
          {SIGNED_OUT_MESSAGE}{" "}
          {/* A new tab, so this one keeps its Bluetooth connection. */}
          <a className="underline" href="/login" target="_blank">
            Sign in again
          </a>
        </p>
      )}
      {problem === "unreachable" && (
        <p className="text-destructive text-sm font-medium">
          Cannot reach PrintKit. Check the internet connection on this device.
        </p>
      )}
      {pauseCause && (
        <>
          <p className="text-destructive text-sm font-medium">
            {PAUSE_MESSAGE[pauseCause]}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              focusAfterResume.current?.focus();
              resume();
            }}
          >
            Resume
          </Button>
        </>
      )}
    </div>
  );
}
