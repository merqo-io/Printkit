"use client";

import { Button } from "@merqo/ui/primitives";
import { useBridge } from "./bridge-provider";

/**
 * What a connected tab has to own up to: it cannot reach PrintKit, or it has
 * stopped after a failed label. Shown wherever the connection state is shown.
 */
export function BridgeNotice() {
  const { paused, problem, resume } = useBridge();
  if (!paused && !problem) return null;

  return (
    <div role="alert" className="flex basis-full flex-wrap items-center gap-3">
      {problem === "signed-out" && (
        <p className="text-destructive text-sm font-medium">
          You are signed out, so nothing is printing.{" "}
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
      {paused && (
        <>
          <p className="text-destructive text-sm font-medium">
            Printing paused after a label failed. Check the printer, then press
            Resume. Waiting labels are kept.
          </p>
          <Button size="sm" variant="outline" onClick={resume}>
            Resume
          </Button>
        </>
      )}
    </div>
  );
}
