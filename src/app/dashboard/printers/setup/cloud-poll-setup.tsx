"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton, useAsyncAction } from "@merqo/ui";
import { toast } from "sonner";
import { Button } from "@merqo/ui/primitives";
import { TextLink } from "@/components/text-link";
import { catalogName, type CatalogEntry } from "@/lib/printer-catalog";
import { createPrinterUrl } from "./actions";
import { SETUP_FAILED } from "./messages";
import { Step, Steps, WaitingForPrinter } from "./setup-step";

export function CloudPollSetup({
  entry,
  locationId,
  addressMade = false,
}: {
  entry: CatalogEntry;
  locationId: string;
  /** The booth already has an address. It is stored hashed, so it cannot be shown again. */
  addressMade?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { pending: busy, run } = useAsyncAction((fn: () => Promise<void>) =>
    fn(),
  );
  const titleRef = useRef<HTMLParagraphElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  // The trigger is unmounted while the panel is open, so focus can only go
  // back to it after the re-render that brings it back.
  useEffect(() => {
    if (confirming) {
      titleRef.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      triggerRef.current?.focus();
    }
  }, [confirming]);

  const cancelConfirm = () => {
    restoreFocus.current = true;
    setConfirming(false);
  };

  const onCreate = async () => {
    return run(async () => {
      try {
        const result = await createPrinterUrl(locationId, entry.id);

        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setUrl(result.url);
        restoreFocus.current = true;
        setConfirming(false);
      } catch {
        toast.error(SETUP_FAILED);
      }
    });
  };

  if (entry.id === "virtual") {
    // The virtual printer mints its own token on its own page, so no
    // address is made here.
    return (
      <Steps>
        <Step number={1} title="Open the virtual printer page">
          <p className="text-muted-foreground text-sm">
            <TextLink href="/dashboard/printers/virtual">
              Open the virtual printer.
            </TextLink>
          </p>
        </Step>

        <Step number={2} title="Start it for this booth">
          <p className="text-muted-foreground text-sm">
            Pick this booth and press &quot;Start virtual printer&quot;. Keep
            that page open while you test.
          </p>
        </Step>

        <Step number={3} title="Wait for it to connect">
          <WaitingForPrinter locationId={locationId} />
        </Step>
      </Steps>
    );
  }

  const renewControls = confirming ? (
    <div
      role="alertdialog"
      aria-labelledby="new-address-title"
      aria-describedby="new-address-details"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) cancelConfirm();
      }}
      className="bg-muted/50 space-y-3 rounded-md border p-4"
    >
      <p
        id="new-address-title"
        ref={titleRef}
        tabIndex={-1}
        className="font-medium outline-none"
      >
        Make a new address?
      </p>
      <p id="new-address-details" className="text-muted-foreground text-sm">
        The old address stops working at once. The printer will not print again
        until you paste the new address into its settings.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          size="sm"
          onClick={onCreate}
          disabled={busy}
        >
          {busy ? "Working…" : "Make a new address"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={cancelConfirm}
          disabled={busy}
        >
          Keep the old one
        </Button>
      </div>
    </div>
  ) : (
    <Button
      ref={triggerRef}
      variant="outline"
      size="sm"
      className="border-warning/45 text-warning-text"
      onClick={() => setConfirming(true)}
    >
      Make a new address
    </Button>
  );

  let addressStep = (
    <Button onClick={onCreate} disabled={busy}>
      {busy ? "Working…" : "Create the address"}
    </Button>
  );
  if (url) {
    addressStep = (
      <div className="space-y-2">
        <code className="bg-muted block rounded-md px-3 py-2 font-mono text-xs break-all">
          {url}
        </code>
        <CopyButton
          value={url}
          label="Copy address"
          onCopied={() => toast.success("Address copied")}
          onError={() => toast.error("Could not copy the address")}
        />
        <p className="text-muted-foreground text-xs">
          Keep this private. Anyone with it can print to this booth. Make a new
          one if it leaks. The old one stops working.
        </p>
        {renewControls}
      </div>
    );
  } else if (addressMade) {
    addressStep = (
      <div className="space-y-2">
        <p role="status" className="text-success-text text-sm font-medium">
          Your printer is set up
        </p>
        <p className="text-muted-foreground text-xs">
          Its address is already saved in the printer and cannot be shown again.
          Only make a new one if the address leaked or you are setting up a
          different printer. The old one stops working.
        </p>
        {renewControls}
      </div>
    );
  }

  return (
    <Steps>
      <Step number={1} title="Get this booth's printer address">
        {addressStep}
      </Step>

      <Step
        number={2}
        title={`Open the ${catalogName(entry)}'s own settings page`}
      >
        <p className="text-muted-foreground text-sm">
          Put the printer on the same WiFi as your phone or tablet, then open
          its settings page in a browser. The printer&apos;s manual shows how to
          find its address.
        </p>
      </Step>

      <Step number={3} title="Paste the address into the printer's settings">
        <p className="text-muted-foreground text-sm">
          Turn on the printer&apos;s cloud printing option, paste this address
          where it asks for a server or URL, then save and restart the printer.
        </p>
        <details className="text-muted-foreground mt-2 text-xs">
          <summary className="cursor-pointer">Printer settings details</summary>
          <p className="mt-1">
            Star calls the option CloudPRNT. If it asks how often to check for
            labels, set it to 5 seconds.
          </p>
        </details>
      </Step>

      <Step number={4} title="Wait for it to connect">
        <WaitingForPrinter locationId={locationId} />
      </Step>
    </Steps>
  );
}
