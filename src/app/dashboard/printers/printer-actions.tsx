"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@merqo/ui";
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@merqo/ui/primitives";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removePrinter } from "./actions";
import { getCatalogEntry } from "@/lib/printer-catalog";
import { InfoButton } from "@/components/info-button";
import { BridgeConnect } from "../bridge/bridge-connect";
import { TestPrintButton } from "./test-print-button";
import { TestReceiptButton } from "./test-receipt-button";

export type PrinterActionsProps = {
  locationId: string;
  boothLabel: string;
  catalogId: string;
  connector: string;
  offline?: boolean;
  /** Booth name, status and model, drawn at the top-left of the card. */
  headline?: ReactNode;
  /** The "what to do" line for an offline printer, shown under the header. */
  offlineHint?: ReactNode;
};

type Pending = "remove" | "change" | null;

// Coarse pointers get the 44px touch target the rest of the page uses.
const ITEM = "pointer-coarse:h-11";

// A receipt printer prints receipts, not stickers. The virtual printer is a
// label printer that previews receipts at 80mm, so it takes both. An unknown
// catalog id keeps the label test the page always offered.
function testsFor(catalogId: string): { label: boolean; receipt: boolean } {
  const entry = getCatalogEntry(catalogId);
  if (!entry) return { label: true, receipt: false };
  if (entry.kind === "receipt") return { label: false, receipt: true };
  return { label: true, receipt: entry.id === "virtual" };
}

// Below md the action buttons share an even two-column grid; md and up keep
// the original wrapping row.
const BTN = "max-md:w-full";
const SPAN = "max-md:col-span-2";

// An odd action count would leave the last button alone in its row, so it
// spans both columns of the mobile grid.
function layoutFor(
  connector: string,
  hasPrimary: boolean,
  tests: { label: boolean; receipt: boolean },
) {
  const showDesign = connector !== "vendor_cloud";
  const actions = (hasPrimary ? 1 : 0) + (showDesign ? 1 : 0) + 1;
  return {
    showDesign,
    oddActions: actions % 2 === 1,
    testCount: (tests.label ? 1 : 0) + (tests.receipt ? 1 : 0),
  };
}

const PRIMARY: Record<string, string> = {
  cloud_poll: "Printer address",
  vendor_cloud: "Edit serial and key",
};

/**
 * One card body per booth printer: the header (booth, status, quiet remove
 * icon), the connector's main task and "More" links on the left, and a single
 * test row whose buttons each carry an (i) saying what they print. Remove
 * printer lives in the header, apart from the status, and still asks before it
 * acts.
 */
export function PrinterActions(props: PrinterActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<Exclude<Pending, null>>("remove");
  const offlineNoteId = useId();
  const testHeadingId = useId();
  const location = encodeURIComponent(props.locationId);
  const setupHref = `/dashboard/printers/setup?location=${location}&model=${encodeURIComponent(props.catalogId)}`;
  const primaryLabel = PRIMARY[props.connector];
  const tests = testsFor(props.catalogId);
  const { showDesign, oddActions, testCount } = layoutFor(
    props.connector,
    !!primaryLabel,
    tests,
  );

  const ask = (kind: Exclude<Pending, null>) => {
    opener.current = kind;
    setPending(kind);
  };

  const cancel = () => setPending(null);

  // Focus returns to the control that opened the dialog once it has closed;
  // doing it earlier is undone by the dialog's focus trap. "Use a different
  // printer" opens from the More menu, "Remove printer" from the header icon.
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && pending === null) {
      (opener.current === "remove" ? removeRef : triggerRef).current?.focus();
    }
    wasPending.current = pending !== null;
  }, [pending]);

  // Throwing keeps the shared dialog open with the message, so a failed
  // removal can be retried without reopening it.
  const confirm = async () => {
    if (!pending) return;
    const next = pending;
    let result;
    try {
      result = await removePrinter(props.locationId);
    } catch {
      throw new Error("Could not remove the printer. Please try again.");
    }
    if (!result.ok) throw new Error(result.error);
    if (next === "change") {
      router.push(`/dashboard/printers/new?location=${location}`);
    } else {
      toast.success("Printer removed");
      router.refresh();
    }
  };

  const confirmLabel =
    pending === "change" ? "Remove and choose another" : "Remove printer";

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        {props.headline}
        <Button
          ref={removeRef}
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive -mt-1 -mr-1 ml-auto size-11 shrink-0 md:size-8"
          aria-label="Remove printer"
          title="Remove printer"
          onClick={() => ask("remove")}
        >
          <Trash2 aria-hidden className="size-4" />
        </Button>
      </div>

      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-x-6 lg:gap-y-4 lg:space-y-0">
        {/* lg:contents lifts the hint and button row into the shared grid so
            the button row lands on the same row as the test buttons. */}
        <div className="space-y-4 lg:contents">
          {props.offlineHint && (
            <div className="lg:col-start-1 lg:row-start-1">
              {props.offlineHint}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center lg:col-start-1 lg:row-start-2">
            {props.connector === "bridge" && (
              <div className="contents max-md:[&_button]:min-h-11 max-md:[&>*]:col-span-2">
                <BridgeConnect
                  locationId={props.locationId}
                  label={props.boothLabel}
                  size="sm"
                  inRow
                />
              </div>
            )}
            {primaryLabel && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className={cn("min-h-11 md:min-h-0", BTN)}
              >
                <Link href={setupHref}>{primaryLabel}</Link>
              </Button>
            )}
            {showDesign && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className={cn("min-h-11 md:min-h-0", BTN)}
              >
                <Link
                  href={`/dashboard/printers/designer?location=${location}`}
                >
                  Design label
                </Link>
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={triggerRef}
                  variant="outline"
                  size="sm"
                  className={cn("min-h-11 md:min-h-0", BTN, oddActions && SPAN)}
                >
                  More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                <DropdownMenuItem
                  className={ITEM}
                  onSelect={() => ask("change")}
                >
                  Use a different printer
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <section
          aria-labelledby={testHeadingId}
          className="space-y-4 border-t pt-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:grid lg:grid-rows-subgrid lg:space-y-0 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6"
        >
          <div className="flex items-center gap-1 lg:self-end">
            <h3 id={testHeadingId} className="text-sm font-medium">
              Test this printer
            </h3>
            {props.offline && (
              <InfoButton
                topic="tests_offline"
                ariaLabel="Why are tests unavailable?"
              />
            )}
            {props.offline && (
              <p id={offlineNoteId} className="sr-only">
                Tests are available once the printer is back online.
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center md:gap-x-4 md:gap-y-2">
            {tests.label && (
              <div
                className={cn(
                  "flex flex-wrap items-center gap-x-1 gap-y-2 max-md:[&>button:first-child]:min-w-0 max-md:[&>button:first-child]:flex-1 max-md:[&>button:first-child]:px-2",
                  testCount === 1 && SPAN,
                )}
              >
                <TestPrintButton
                  locationId={props.locationId}
                  offline={props.offline}
                  offlineNoteId={offlineNoteId}
                />
                <InfoButton topic="test_label" />
              </div>
            )}
            {tests.receipt && (
              <div
                className={cn(
                  "flex flex-wrap items-center gap-x-1 gap-y-2 max-md:[&>button:first-child]:min-w-0 max-md:[&>button:first-child]:flex-1 max-md:[&>button:first-child]:px-2",
                  testCount === 1 && SPAN,
                )}
              >
                <TestReceiptButton
                  locationId={props.locationId}
                  offline={props.offline}
                  offlineNoteId={offlineNoteId}
                />
                <InfoButton topic="test_receipt" />
              </div>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) cancel();
        }}
        title={
          pending === "change"
            ? `Use a different printer for ${props.boothLabel}?`
            : `Remove the printer from ${props.boothLabel}?`
        }
        description="This printer will stop receiving orders. Orders still queued wait up to 30 minutes for a new printer."
        confirmLabel={confirmLabel}
        pendingLabel="Removing…"
        variant="destructive"
        onConfirm={confirm}
      />
    </div>
  );
}
