"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@merqo/ui";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@merqo/ui/primitives";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removePrinter } from "./actions";
import { getCatalogEntry, isReceiptPrinter } from "@/lib/printer-catalog";
import { BridgeConnect } from "../bridge/bridge-connect";
import { TestPrintButton } from "./test-print-button";
import { TestReceiptButton } from "./test-receipt-button";

export type PrinterActionsProps = {
  locationId: string;
  boothLabel: string;
  catalogId: string;
  connector: string;
  offline?: boolean;
};

type Pending = "remove" | "change" | null;

// Coarse pointers get the 44px touch target the rest of the page uses.
const ITEM = "pointer-coarse:h-11";

// The virtual printer previews receipts at 80mm, so it takes them too.
function handlesReceipts(catalogId: string): boolean {
  const entry = getCatalogEntry(catalogId);
  return !!entry && (isReceiptPrinter(entry) || entry.id === "virtual");
}

const PRIMARY: Record<string, string> = {
  cloud_poll: "Printer address",
  vendor_cloud: "Edit serial and key",
};

/**
 * One action group per booth printer: the connector's main task stays
 * visible, secondary links sit under "More", and the destructive Remove
 * printer stays a visible button after it so vendors can find it.
 */
export function PrinterActions(props: PrinterActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState<Pending>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<Exclude<Pending, null>>("remove");
  const location = encodeURIComponent(props.locationId);
  const setupHref = `/dashboard/printers/setup?location=${location}&model=${encodeURIComponent(props.catalogId)}`;
  const primaryLabel = PRIMARY[props.connector];

  const ask = (kind: Exclude<Pending, null>) => {
    opener.current = kind;
    setPending(kind);
  };

  const cancel = () => setPending(null);

  // Focus returns to the control that opened the dialog once it has closed;
  // doing it earlier is undone by the dialog's focus trap. "Use a different
  // printer" opens from the More menu, "Remove printer" from its own button.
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
    <div className="flex flex-wrap items-center gap-2">
      {props.connector === "bridge" && (
        <div className="contents max-md:[&_button]:min-h-11">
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
          className="min-h-11 md:min-h-0"
        >
          <Link href={setupHref}>{primaryLabel}</Link>
        </Button>
      )}
      {props.connector !== "vendor_cloud" && (
        <Button
          asChild
          variant="outline"
          size="sm"
          className="min-h-11 md:min-h-0"
        >
          <Link href={`/dashboard/printers/designer?location=${location}`}>
            Design label
          </Link>
        </Button>
      )}
      <TestPrintButton locationId={props.locationId} offline={props.offline} />
      {handlesReceipts(props.catalogId) && (
        <TestReceiptButton
          locationId={props.locationId}
          offline={props.offline}
        />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            variant="outline"
            size="sm"
            className="min-h-11 md:min-h-0"
          >
            More
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem asChild className={ITEM}>
            <Link href={setupHref}>View setup steps</Link>
          </DropdownMenuItem>
          <DropdownMenuItem className={ITEM} onSelect={() => ask("change")}>
            Use a different printer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        ref={removeRef}
        variant="outline"
        size="sm"
        className={`${ITEM} text-destructive hover:bg-destructive/10 hover:text-destructive`}
        onClick={() => ask("remove")}
      >
        <Trash2 aria-hidden className="size-4" />
        Remove printer
      </Button>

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
