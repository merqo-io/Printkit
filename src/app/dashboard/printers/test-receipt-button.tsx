"use client";

import { useState } from "react";
import { Button } from "@merqo/ui/primitives";
import { LabelsUpgradeMessage } from "@/components/labels-upgrade-message";
import { sendTestReceipt } from "./actions";

type Outcome = {
  tone: "ok" | "error";
  text: string;
  upgradeUrl?: string;
} | null;

/** Sends a sample order as a customer receipt plus a kitchen copy. */
export function TestReceiptButton({
  locationId,
  offline = false,
  offlineNoteId,
}: {
  locationId: string;
  offline?: boolean;
  /** The parent's offline note that explains why the button is disabled. */
  offlineNoteId?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setOutcome(null);
    try {
      const result = await sendTestReceipt(locationId);
      setOutcome(
        result.ok
          ? {
              tone: "ok",
              text: result.offline
                ? "Test receipt queued. It will print when the printer is back online."
                : "Test receipt and kitchen copy sent. They should print in a few seconds.",
            }
          : {
              tone: "error",
              text: result.error,
              upgradeUrl: result.upgradeUrl,
            },
      );
    } catch {
      setOutcome({
        tone: "error",
        text: "Could not send the test receipt. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="min-h-11 md:min-h-0"
        onClick={send}
        disabled={busy || offline}
        aria-describedby={offline ? offlineNoteId : undefined}
      >
        {busy ? "Sending…" : "Print test receipt"}
      </Button>
      {outcome && (
        <p
          role={outcome.tone === "error" ? "alert" : "status"}
          className={
            outcome.tone === "error"
              ? "text-destructive order-last w-full text-sm"
              : "text-success-text order-last w-full text-sm"
          }
        >
          {outcome.upgradeUrl ? (
            <LabelsUpgradeMessage
              message={outcome.text}
              upgradeUrl={outcome.upgradeUrl}
            />
          ) : (
            outcome.text
          )}
        </p>
      )}
    </>
  );
}
