import { Badge, cn } from "@merqo/ui/primitives";
import { formatDateTime } from "@merqo/ui";

export type PrinterHeadlineProps = {
  label: string;
  printerName: string | null;
  connectorLabel: string;
  verified: boolean;
  state: "online" | "offline" | "not_set_up";
  lastSeenAt: string | null;
};

const TONE: Record<PrinterHeadlineProps["state"], string> = {
  online: "bg-success",
  offline: "bg-muted-foreground",
  not_set_up: "bg-warning",
};

function describe(props: PrinterHeadlineProps): string {
  if (props.state === "not_set_up") return "No printer yet";
  if (props.state === "online") return "Printer connected";
  return props.lastSeenAt
    ? `Offline since ${formatDateTime(props.lastSeenAt)}`
    : "Offline";
}

/**
 * The booth name with its status right beside it, and the printer model and
 * connection type under both, so one glance answers "which booth, is it up,
 * what is it".
 */
export function PrinterHeadline(props: PrinterHeadlineProps) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold max-md:max-w-full max-md:truncate">
          {props.label}
        </h2>
        <span className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn("size-2.5 shrink-0 rounded-full", TONE[props.state])}
          />
          <span
            role="status"
            aria-live="polite"
            className={cn(
              "text-sm",
              props.state === "online"
                ? "text-success-text font-medium"
                : "text-muted-foreground",
            )}
          >
            {describe(props)}
          </span>
        </span>
      </div>
      <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {props.printerName ? (
          <span className="flex min-w-0 gap-2">
            <span className="max-md:truncate">{props.printerName}</span>
            <span aria-hidden>·</span>
          </span>
        ) : null}
        <span>{props.connectorLabel}</span>
        {!props.verified && (
          <Badge variant="outline">New model, still being checked</Badge>
        )}
      </p>
    </div>
  );
}
