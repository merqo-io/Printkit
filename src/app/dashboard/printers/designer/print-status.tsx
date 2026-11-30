import { Button } from "@merqo/ui/primitives";
import type { SendTestPrintResult } from "../actions";
import { LabelsUpgradeMessage } from "@/components/labels-upgrade-message";

export type PrintOutcome = {
  tone: "ok" | "error" | "info";
  text: string;
  upgradeUrl?: string;
} | null;

export function printOutcomeOf(result: SendTestPrintResult): PrintOutcome {
  if (!result.ok) {
    if (result.retryAfterSeconds) {
      return {
        tone: "info",
        text: `Printer is busy, try again in ${result.retryAfterSeconds}s.`,
      };
    }
    return { tone: "error", text: result.error, upgradeUrl: result.upgradeUrl };
  }
  if (result.designIgnored) {
    return {
      tone: "info",
      text: "Saved design couldn’t be used; printed the default test label.",
    };
  }
  return {
    tone: "ok",
    text: result.offline
      ? "Test label queued. It will print when the printer is back online."
      : "Test label sent. It should print in a few seconds.",
  };
}

const TONE_CLASS = {
  ok: "text-success-text text-sm",
  error: "text-destructive text-sm",
  info: "text-muted-foreground text-sm",
} as const;

export function PrintStatus({
  blocker,
  outcome,
  onCheckAgain,
  standardLabelOnly,
}: {
  blocker: string;
  outcome: PrintOutcome;
  onCheckAgain?: () => void;
  standardLabelOnly?: boolean;
}) {
  return (
    <div id="designer-print-status" className="space-y-1">
      <p className="text-muted-foreground text-sm">
        The preview uses the printer renderer and does not print. Print test
        label saves your changes first, then sends a sample order to this
        booth&apos;s printer.
      </p>
      {blocker && (
        <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
          {blocker}
          {onCheckAgain && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCheckAgain}
            >
              Check again
            </Button>
          )}
        </p>
      )}
      {standardLabelOnly && (
        <p className="text-muted-foreground text-sm">
          This printer prints the standard label; designs apply to label
          printers.
        </p>
      )}
      {outcome && (
        <p
          role={outcome.tone === "error" ? "alert" : "status"}
          className={TONE_CLASS[outcome.tone]}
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
    </div>
  );
}
