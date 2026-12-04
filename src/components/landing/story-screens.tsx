import { Button, cn } from "@merqo/ui/primitives";
import { JobStatusBadge } from "@/app/dashboard/job-status-badge";
import { examples } from "@/app/dashboard/printers/designer/sticker-content";
import { CONNECTED, PAIR_BUTTON, PrinterSlot } from "./screens";

const ORDER = `${examples.item_name}, ${examples.item_options.split("\n").join(", ")}`;

const EARLIER_JOBS = [
  { n: "No. 0", who: "Mei", item: "Teh" },
  { n: "No. 99", who: "Raj", item: "Milo" },
];

/** The customer's side: a qkit-style ordering screen, then the confirmation. */
export function StoryPhoneScreen({
  stage,
  onPlace,
}: {
  stage: number;
  onPlace: () => void;
}) {
  const sent = stage >= 2;
  return (
    <div className="flex h-full flex-col gap-3 text-left text-xs">
      <div>
        <p className="font-display text-base leading-tight font-semibold">
          {examples.booth_name}
        </p>
        <p className="text-muted-foreground">Order from your phone</p>
      </div>
      {sent ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <span
            aria-hidden
            className="bg-success/15 text-success-text grid size-10 place-items-center rounded-full text-lg font-bold"
          >
            ✓
          </span>
          <p className="text-sm font-semibold">Order sent</p>
          <p className="text-muted-foreground">
            {examples.order_number} for {examples.customer_name}
          </p>
          <p className="text-muted-foreground">
            The stall is getting your label ready.
          </p>
        </div>
      ) : (
        <>
          <ul className="flex-1 space-y-2">
            <li className="rounded-lg border p-2.5">
              <p className="text-sm font-semibold">{examples.item_name}</p>
              <p className="text-muted-foreground">
                {examples.item_options.split("\n").join(" · ")}
              </p>
              <p className="mt-1 font-semibold">Qty 1</p>
            </li>
            <li className="text-muted-foreground rounded-lg border border-dashed p-2.5">
              Teh · Milo · Kaya Toast
            </li>
          </ul>
          <Button
            type="button"
            size="sm"
            disabled={stage !== 1}
            onClick={onPlace}
            className="min-h-11 w-full"
          >
            Place order
          </Button>
          {stage === 0 ? (
            <p className="text-muted-foreground -mt-1 text-center">
              Pair the printer first.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

/** The vendor's side: the printkit dashboard and the printer beside it. */
export function StoryDashboardScreen({
  stage,
  onPair,
  onHistory,
}: {
  stage: number;
  onPair: () => void;
  onHistory: () => void;
}) {
  const paired = stage >= 1;
  return (
    <div className="flex h-full flex-col gap-3 text-left text-xs">
      <div className="flex items-center justify-between">
        <p className="font-display text-base leading-tight font-semibold">
          {stage === 4 ? "History" : "Print queue"}
        </p>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 font-medium",
            paired ? "bg-success/15 text-success-text" : "bg-muted",
          )}
        >
          {paired ? CONNECTED : "Not connected"}
        </span>
      </div>

      <div className="flex-1 space-y-2">
        {stage === 0 ? (
          <div className="space-y-2 rounded-lg border p-2.5">
            <p className="font-semibold">NIIMBOT B1</p>
            <p className="text-muted-foreground">
              Switch the printer on, then pair it over Bluetooth.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={onPair}
              className="min-h-11 w-full"
            >
              {PAIR_BUTTON}
            </Button>
          </div>
        ) : null}
        {stage === 1 ? (
          <p className="text-muted-foreground rounded-lg border border-dashed p-2.5">
            Waiting for the next order from qkit.
          </p>
        ) : null}
        {stage === 2 || stage === 3 ? (
          <div className="rounded-lg border p-2.5">
            <p className="font-semibold">
              {examples.order_number} {examples.customer_name}
            </p>
            <p className="text-muted-foreground">{ORDER}</p>
            <div className="mt-2">
              <JobStatusBadge status={stage === 2 ? "queued" : "printed"} />
            </div>
          </div>
        ) : null}
        {stage === 4 ? (
          <ul className="space-y-1.5">
            <li className="flex items-center justify-between rounded-lg border p-2">
              <span>
                <span className="font-semibold">
                  {examples.order_number} {examples.customer_name}
                </span>
                <span className="text-muted-foreground block">
                  {examples.item_name}
                </span>
              </span>
              <JobStatusBadge status="printed" />
            </li>
            {EARLIER_JOBS.map((j) => (
              <li
                key={j.n}
                className="flex items-center justify-between rounded-lg border p-2 opacity-70"
              >
                <span>
                  <span className="font-semibold">
                    {j.n} {j.who}
                  </span>
                  <span className="text-muted-foreground block">{j.item}</span>
                </span>
                <JobStatusBadge status="printed" />
              </li>
            ))}
          </ul>
        ) : null}
        {stage === 3 ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onHistory}
            className="min-h-11 w-full"
          >
            Open history
          </Button>
        ) : null}
      </div>

      <div className="flex flex-none justify-center">
        {paired ? (
          <PrinterSlot printed={stage >= 3} />
        ) : (
          <div className="text-muted-foreground bg-muted rounded-lg border border-dashed px-4 py-3 font-medium">
            NIIMBOT B1 · off
          </div>
        )}
      </div>
    </div>
  );
}
