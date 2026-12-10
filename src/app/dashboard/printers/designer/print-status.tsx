import { RefreshCw } from "lucide-react";
import { cn } from "@merqo/ui/primitives";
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

export function printBlockReason(printer?: { offline?: boolean }): string {
  if (!printer) return "Add a printer to this booth to print a test label.";
  if (printer.offline)
    return "The printer is offline. Test printing is off until it is back online.";
  return "";
}

const PILL = {
  none: { label: "No printer", dot: "bg-muted-foreground" },
  offline: { label: "Printer offline", dot: "bg-warning" },
  online: { label: "Printer online", dot: "bg-success" },
} as const;

/** Printer state as a dot and a word in the toolbar, with a retry when offline. */
export function PrinterStatusPill({
  hasPrinter,
  offline,
  onCheckAgain,
  checking = false,
}: {
  hasPrinter: boolean;
  offline: boolean;
  onCheckAgain?: () => void;
  /** True while a manual re-check is in flight. */
  checking?: boolean;
}) {
  let state: keyof typeof PILL = "online";
  if (!hasPrinter) state = "none";
  else if (offline) state = "offline";
  const { label, dot } = PILL[state];
  return (
    <span
      role="status"
      className="bg-muted text-foreground inline-flex h-9 shrink-0 items-center gap-2 rounded-full pr-1.5 pl-3 text-sm font-medium whitespace-nowrap pointer-coarse:h-11"
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
      <span>
        {label.startsWith("Printer ") ? (
          <>
            <span className="max-sm:hidden">Printer </span>
            {label.slice(8)}
          </>
        ) : (
          label
        )}
      </span>
      {offline && onCheckAgain ? (
        <button
          type="button"
          aria-label="Check again"
          title="Check again"
          aria-disabled={checking ? true : undefined}
          aria-busy={checking}
          onClick={() => {
            // aria-disabled, not disabled, so focus stays on the button.
            if (!checking) onCheckAgain();
          }}
          className="hover:bg-background focus-visible:ring-ring inline-flex size-7 items-center justify-center rounded-full focus-visible:ring-2 aria-disabled:cursor-progress pointer-coarse:size-11"
        >
          <RefreshCw
            aria-hidden="true"
            className={cn(
              "size-3.5",
              checking && "animate-spin motion-reduce:animate-none",
            )}
          />
        </button>
      ) : (
        <span className="pr-1.5" aria-hidden="true" />
      )}
      <span className="sr-only">
        {checking ? "Checking printer status…" : ""}
      </span>
    </span>
  );
}

/** The blocker is read out to assistive tech; sighted users get it as the Print test tooltip, since the header status pill already shows the printer state. */
export function PrintStatus({
  blocker,
  outcome,
  standardLabelOnly,
}: {
  blocker: string;
  outcome: PrintOutcome;
  standardLabelOnly?: boolean;
}) {
  return (
    <div id="designer-print-status" className="space-y-1">
      <p className="sr-only">
        The preview uses the printer renderer and does not print. Print test
        saves your changes first, then sends a sample order to this booth&apos;s
        printer.
      </p>
      {blocker && (
        <p data-testid="print-blocker" className="sr-only">
          {blocker}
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
