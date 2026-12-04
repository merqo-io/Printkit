import { JobStatusBadge } from "@/app/dashboard/job-status-badge";
import { examples } from "@/app/dashboard/printers/designer/sticker-content";
import type { PrintJobStatus } from "@/lib/print-jobs";

/** Strings lifted from the Bridge panel (`dashboard/bridge/bridge-panel.tsx`). */
export const PAIR_BUTTON = "Connect printer";
export const CONNECTED = "Connected";

const SCREEN = "flex h-full flex-col gap-3 p-3 text-left text-xs";

/** One print job as the order lands, with the status the dashboard shows. */
export function JobScreen({
  status,
  showJob = true,
}: {
  status: PrintJobStatus;
  showJob?: boolean;
}) {
  return (
    <div className={SCREEN}>
      <p className="text-success-text font-medium">{CONNECTED}</p>
      {showJob ? (
        <div className="rounded-lg border p-2">
          <p className="font-medium">
            {examples.order_number} {examples.customer_name}
          </p>
          <p className="text-muted-foreground">{examples.item_name}</p>
          <div className="mt-2">
            <JobStatusBadge status={status} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The label as the designer's sample shows it. It keeps a real label's square
 * edge rather than the page's card radius.
 */
export function TicketLabel() {
  return (
    <div
      role="img"
      aria-label={`Label ${examples.order_number} ${examples.customer_name}, ${examples.item_name}`}
      className="border-foreground w-36 border-2 bg-white p-2 text-left text-xs leading-snug text-black"
    >
      <p className="text-base font-bold">{examples.order_number}</p>
      <p className="font-semibold">{examples.customer_name}</p>
      <p>{examples.item_name}</p>
      <p className="whitespace-pre-line">{examples.item_options}</p>
      <p className="mt-1 flex justify-between">
        <span>{examples.unit_position}</span>
        <span>{examples.booth_name}</span>
      </p>
    </div>
  );
}

/** Paper slot of a printer; the label slides out of it once printed. */
export function PrinterSlot({ printed }: { printed: boolean }) {
  return (
    <div className="flex flex-col items-center">
      <div className="bg-muted rounded-lg border px-4 py-3 text-xs font-medium">
        NIIMBOT B1
      </div>
      <div className="bg-foreground h-px w-32" />
      <div className="h-40 overflow-hidden">
        <div
          className={`transition-transform duration-700 motion-reduce:transition-none ${printed ? "translate-y-0" : "-translate-y-full"}`}
        >
          <TicketLabel />
        </div>
      </div>
    </div>
  );
}
