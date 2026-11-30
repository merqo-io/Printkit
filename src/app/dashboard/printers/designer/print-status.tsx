import { LabelsUpgradeMessage } from "@/components/labels-upgrade-message";

export type PrintOutcome = {
  tone: "ok" | "error";
  text: string;
  upgradeUrl?: string;
} | null;

export function PrintStatus({
  blocker,
  outcome,
}: {
  blocker: string;
  outcome: PrintOutcome;
}) {
  return (
    <div id="designer-print-status" className="space-y-1">
      <p className="text-muted-foreground text-sm">
        The preview uses the printer renderer and does not print. Print test
        label saves your changes first, then sends a sample order to this
        booth&apos;s printer.
      </p>
      {blocker && <p className="text-muted-foreground text-sm">{blocker}</p>}
      {outcome && (
        <p
          role={outcome.tone === "error" ? "alert" : "status"}
          className={
            outcome.tone === "error"
              ? "text-destructive text-sm"
              : "text-success-text text-sm"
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
    </div>
  );
}
