"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@merqo/ui/primitives";
import { useBridge } from "./bridge-provider";
import { REFUSAL_MESSAGE } from "./bridge-messages";

/**
 * For the booth's controls, not the message: a view opening onto an earlier
 * refusal checks whether the printer has been set up again since.
 */
export function useRefusalRecheck(locationId: string) {
  const { recheckRefusal } = useBridge();
  useEffect(() => {
    void recheckRefusal(locationId);
  }, [locationId, recheckRefusal]);
}

/**
 * Why this tab let a booth go. There is deliberately no connect button: a new
 * printer is chosen in setup, never brought back from here.
 */
export function BridgeRefusal() {
  const { refusal, dismissRefusal } = useBridge();
  if (!refusal) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="text-destructive text-sm font-medium">
        {REFUSAL_MESSAGE[refusal.reason]}{" "}
        {refusal.reason === "refused" && (
          <Link
            className="text-foreground underline"
            href={`/dashboard/printers/new?location=${encodeURIComponent(
              refusal.locationId,
            )}`}
            onClick={dismissRefusal}
          >
            Set up a printer
          </Link>
        )}
      </p>
      <Button variant="outline" size="sm" onClick={dismissRefusal}>
        Dismiss
      </Button>
    </div>
  );
}
