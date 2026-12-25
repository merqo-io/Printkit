import { Timestamp } from "@merqo/ui";
import { Badge } from "@merqo/ui/primitives";
import type { VendorDetail } from "@/lib/admin/vendors";
import { catalogName, getCatalogEntry } from "@/lib/printer-catalog";
import { printerState } from "@/lib/printers";

type Booth = VendorDetail["booths"][number];
type Job = VendorDetail["jobs"][number];

const STATUS_NAMES: Record<string, string> = {
  queued: "Waiting",
  sent: "Sent to printer",
  printed: "Printed",
  failed: "Failed",
};

// The dashboard's wording for these reasons tells the vendor what to press, so
// staff get only what happened.
const FAILURE_WORDS: Record<string, string> = {
  expired: "The printer did not pick this print job up within 30 minutes.",
  printer_offline: "The printer was offline.",
  driver_error: "The printer could not take this print job.",
  device_reported_error:
    "The printer did not confirm this print job. It may have printed.",
  cancelled: "Cancelled.",
  unrouted: "No booth matched this order.",
};

type Printer = Booth["printers"][number];

function Connection({ printer }: { printer: Printer }) {
  // A maker's cloud never reports in, so it would always look offline.
  if (printer.connector === "vendor_cloud") {
    return "does not report whether it is online";
  }
  const { last_seen_at, catalog_id } = printer;
  if (printerState(last_seen_at, new Date(), catalog_id) === "online") {
    return "online";
  }
  if (!last_seen_at) return "offline, never seen";
  return (
    <>
      offline, last seen <Timestamp value={last_seen_at} variant="datetime" />
    </>
  );
}

function PrinterLine({ printer }: { printer: Printer }) {
  const model = getCatalogEntry(printer.catalog_id);
  const name = `${printer.display_name} (${model ? catalogName(model) : printer.catalog_id})`;
  return (
    <p>
      {name}
      <span className="text-muted-foreground">
        {": "}
        <Connection printer={printer} />
      </span>
    </p>
  );
}

export function BoothsPanel({ booths }: { booths: Booth[] }) {
  if (booths.length === 0) {
    return <p className="text-muted-foreground text-sm">No booths yet.</p>;
  }
  return (
    <ul className="divide-y rounded-lg border">
      {booths.map((booth) => (
        <li
          key={booth.id}
          className="space-y-1 px-5 py-3 text-sm wrap-anywhere"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{booth.label}</span>
            <Badge variant="outline">{booth.source_kit}</Badge>
            <Badge variant={booth.active ? "secondary" : "outline"}>
              {booth.active ? "Active" : "Not active"}
            </Badge>
          </div>
          {booth.printers.length === 0 ? (
            <p className="text-muted-foreground">No printer</p>
          ) : (
            booth.printers.map((printer) => (
              <PrinterLine key={printer.id} printer={printer} />
            ))
          )}
        </li>
      ))}
    </ul>
  );
}

export function JobsPanel({ jobs }: { jobs: Job[] }) {
  if (jobs.length === 0) {
    return <p className="text-muted-foreground text-sm">No print jobs yet.</p>;
  }
  return (
    <ul className="divide-y rounded-lg border">
      {jobs.map((job) => (
        <li key={job.id} className="space-y-1 px-5 py-3 text-sm wrap-anywhere">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge
              variant={job.status === "failed" ? "destructive" : "secondary"}
            >
              {STATUS_NAMES[job.status] ?? job.status}
            </Badge>
            <span className="text-muted-foreground tabular-nums">
              <Timestamp value={job.created_at} variant="datetime" />
            </span>
          </div>
          <p>
            {job.booth ?? "No booth"}
            <span className="text-muted-foreground">, {job.source_kit}</span>
          </p>
          {job.status === "failed" && (
            <p className="text-muted-foreground">
              {FAILURE_WORDS[job.failure_reason ?? ""] ??
                "This print job did not print."}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
