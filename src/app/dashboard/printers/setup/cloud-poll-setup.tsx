"use client";

import { useState } from "react";
import {
  ConfirmDialog,
  CopyButton,
  Timestamp,
  useAsyncAction,
} from "@merqo/ui";
import { toast } from "sonner";
import { AlertDescription, AlertTitle, Button } from "@merqo/ui/primitives";
import { WarningNotice } from "@/components/warning-notice";
import { catalogName, type CatalogEntry } from "@/lib/printer-catalog";
import { createPrinterUrl } from "./actions";
import { SETUP_FAILED } from "./messages";
import {
  AfterReplacing,
  CommitButton,
  useReplacement,
  type Replacing,
} from "./replace-confirm";
import { Step, Steps, WaitingForPrinter } from "./setup-step";

export function CloudPollSetup({
  entry,
  locationId,
  cloudState = "none",
  lastSeenAt = null,
  replacing = null,
}: {
  entry: CatalogEntry;
  locationId: string;
  /** An address is stored hashed, so one already made cannot be shown again. */
  cloudState?: "none" | "address_made" | "seen";
  lastSeenAt?: string | null;
  replacing?: Replacing | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  // `cloudState` is what the server saw at load; the wait below can learn more.
  const [connected, setConnected] = useState(false);
  const shownState = connected && cloudState !== "none" ? "seen" : cloudState;
  const { pending: busy, run } = useAsyncAction((fn: () => Promise<void>) =>
    fn(),
  );

  const replacement = useReplacement(replacing, locationId);

  // Throws so the confirm dialog can keep itself open with the reason.
  const mint = async () => {
    let result;
    try {
      result = await createPrinterUrl(
        locationId,
        entry.id,
        ...replacement.args,
      );
    } catch {
      throw new Error(SETUP_FAILED);
    }
    replacement.settle(result);
    if (!result.ok) throw new Error(result.error);
    setUrl(result.url);
    setConnected(false);
  };

  const onCreate = async () => {
    return run(async () => {
      try {
        await mint();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : SETUP_FAILED);
      }
    });
  };

  let current = null;
  if (url) {
    current = (
      <>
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
      </>
    );
  } else if (shownState === "seen") {
    current = (
      <>
        <p className="text-sm font-medium">
          This printer has connected before.
        </p>
        {lastSeenAt && (
          <p className="text-muted-foreground text-xs">
            Last seen <Timestamp value={lastSeenAt} variant="datetime" />
          </p>
        )}
      </>
    );
  } else if (shownState === "address_made") {
    current = (
      <WarningNotice>
        <AlertTitle className="text-warning-text">Not connected yet</AlertTitle>
        <AlertDescription>
          An address was made but this printer has never used it. If you no
          longer have it, make a new address.
        </AlertDescription>
      </WarningNotice>
    );
  }

  const addressStep = current ? (
    <div className="space-y-2">
      {current}
      <ConfirmDialog
        trigger={
          <Button
            variant="outline"
            size="sm"
            className="border-warning/45 text-warning-text"
          >
            Make a new address
          </Button>
        }
        title="Make a new address?"
        description="The old address stops working at once. The printer will not print again until you paste the new address into its settings."
        confirmLabel="Make a new address"
        cancelLabel="Keep the old one"
        pendingLabel="Working…"
        variant="destructive"
        onConfirm={mint}
      />
    </div>
  ) : (
    <CommitButton
      replacing={replacement.current}
      busy={busy}
      onCommit={onCreate}
    >
      Create the address
    </CommitButton>
  );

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
        {replacement.current ? (
          // The current printer is online and would read as the new one.
          <AfterReplacing />
        ) : (
          // A new address restarts the wait: one already online has stopped
          // polling.
          <WaitingForPrinter
            key={url}
            locationId={locationId}
            timed={url !== null || cloudState !== "none"}
            onOnline={() => setConnected(true)}
          />
        )}
      </Step>
    </Steps>
  );
}
