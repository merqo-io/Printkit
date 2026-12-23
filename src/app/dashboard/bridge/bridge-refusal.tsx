"use client";

import Link from "next/link";
import { useBridge } from "./bridge-provider";
import { REFUSAL_MESSAGE } from "./bridge-messages";

/**
 * Why this tab let a booth go. There is deliberately no connect button: a new
 * printer is chosen in setup, never brought back from here.
 */
export function BridgeRefusal() {
  const { refusal, dismissRefusal } = useBridge();
  if (!refusal) return null;

  return (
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
  );
}
