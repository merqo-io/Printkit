"use client";

import { useEffect, useRef, useState } from "react";
import { FormError, useAsyncAction } from "@merqo/ui";
import { toast } from "sonner";
import { Button } from "@merqo/ui/primitives";
import { Input } from "@merqo/ui/primitives";
import { Label } from "@merqo/ui/primitives";
import type { CatalogEntry } from "@/lib/printer-catalog";
import { registerBrandCloudPrinter } from "./actions";
import { SETUP_FAILED } from "./messages";
import { Step, Steps } from "./setup-step";
import {
  ReplaceConfirm,
  useReplacement,
  type Replacing,
} from "./replace-confirm";

export function VendorCloudSetup({
  entry,
  locationId,
  replacing = null,
}: {
  entry: CatalogEntry;
  locationId: string;
  replacing?: Replacing | null;
}) {
  const [sn, setSn] = useState("");
  const [key, setKey] = useState("");
  const { pending: busy, run } = useAsyncAction((fn: () => Promise<void>) =>
    fn(),
  );
  const [error, setError] = useState("");

  const replacement = useReplacement(replacing, locationId);
  const [confirming, setConfirming] = useState(false);
  // This dialog has no trigger of its own to hand focus back to. Doing it
  // before the dialog has closed is undone by its focus trap.
  const addRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (wasConfirming.current && !confirming) addRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const add = async () => {
    return run(async () => {
      setError("");
      try {
        const result = await registerBrandCloudPrinter(
          locationId,
          entry.id,
          { sn: sn.trim(), key: key.trim() },
          ...replacement.args,
        );
        replacement.settle(result);

        if (!result.ok) {
          setError(result.error);
          return;
        }
        setKey("");
        toast.success("Printer added.");
      } catch {
        setError(SETUP_FAILED);
      }
    });
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (replacement.current) setConfirming(true);
    else void add();
  };

  return (
    <Steps>
      <Step number={1} title="Put the printer where it will be used">
        <p className="text-muted-foreground text-sm">
          {entry.connectivity.includes("4g")
            ? "Insert a data SIM and switch the printer on. It does not need WiFi."
            : "Join the printer to WiFi and switch it on."}
        </p>
      </Step>

      <Step
        number={2}
        title="Type the serial number and key printed on the printer"
      >
        <form onSubmit={onSubmit} className="max-w-sm space-y-3">
          <div className="space-y-1">
            <Label htmlFor="sn">Serial number</Label>
            <Input
              id="sn"
              value={sn}
              onChange={(event) => setSn(event.target.value)}
              placeholder="On the sticker underneath"
              autoComplete="off"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="key">Key</Label>
            <Input
              id="key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="Next to the serial number"
              autoComplete="off"
            />
          </div>
          <p className="text-muted-foreground text-xs">
            We use the key once to claim the printer and never store it.
          </p>
          <FormError message={error} />
          <Button ref={addRef} type="submit" disabled={busy || !sn || !key}>
            {busy ? "Adding…" : "Add this printer"}
          </Button>
        </form>
        {replacement.current && (
          <ReplaceConfirm
            replacing={replacement.current}
            open={confirming}
            onOpenChange={setConfirming}
            onConfirm={add}
          />
        )}
      </Step>

      <Step number={3} title="Check it is connected">
        <p className="text-muted-foreground text-sm">
          Feie printers do not report here yet. Print a test label from Printers
          to check.
        </p>
      </Step>
    </Steps>
  );
}
