"use client";

import { useState } from "react";
import { useAsyncAction } from "@merqo/ui";
import Link from "next/link";
import { TextLink } from "@/components/text-link";
import { toast } from "sonner";
import { AlertDescription, AlertTitle, Button } from "@merqo/ui/primitives";
import { WarningNotice } from "@/components/warning-notice";
import { InfoButton } from "@/components/info-button";
import { BLUETOOTH_WARNING } from "@/lib/printer-info-copy";
import { createBridgePairingCode } from "./actions";
import { SETUP_FAILED } from "./messages";
import { Step, Steps, WaitingForPrinter } from "./setup-step";

export function BridgeSetup({
  locationId,
  boothRef,
}: {
  locationId: string;
  boothRef: string;
}) {
  const [helper, setHelper] = useState<"android" | "pi" | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const { pending: busy, run } = useAsyncAction((fn: () => Promise<void>) =>
    fn(),
  );

  const onPairingCode = async () => {
    return run(async () => {
      try {
        const result = await createBridgePairingCode(locationId);

        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setCode(result.code);
      } catch {
        toast.error(SETUP_FAILED);
      }
    });
  };

  return (
    <div className="space-y-6">
      <WarningNotice>
        <AlertTitle className="text-warning-text">Before you start</AlertTitle>
        <AlertDescription className="space-y-2">
          <p>{BLUETOOTH_WARNING}</p>
          <p>
            <TextLink href="/guides/bluetooth-printers">
              Read the Bluetooth guide
            </TextLink>
          </p>
        </AlertDescription>
      </WarningNotice>

      <Steps>
        <Step number={1} title="Choose the helper device">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={helper === "android" ? "default" : "outline"}
              size="sm"
              onClick={() => setHelper("android")}
            >
              Android phone or laptop
            </Button>
            <Button
              variant={helper === "pi" ? "default" : "outline"}
              size="sm"
              onClick={() => setHelper("pi")}
            >
              Raspberry Pi
            </Button>
            <span className="ml-1 inline-flex">
              <InfoButton topic="helper_device" />
            </span>
          </div>
        </Step>

        {helper === null && (
          <Step number={2} title="Set up the helper device">
            <p className="text-muted-foreground text-sm">
              Choose the helper device above first.
            </p>
          </Step>
        )}

        {helper === "android" && (
          <Step number={2} title="Set that device up next to the printer">
            <p className="text-muted-foreground text-sm">
              Open PrintKit on it in Chrome and press Connect printer. Keep the
              screen on and Battery Saver off. A Windows laptop or a Mac works
              here too. An iPad does not: Apple does not let websites use
              Bluetooth.
            </p>
            <Button asChild size="sm">
              <Link
                href={`/dashboard/bridge?booth=${encodeURIComponent(boothRef)}`}
              >
                Connect a Bluetooth printer
              </Link>
            </Button>
          </Step>
        )}

        {helper === "pi" && (
          <Step number={2} title="Pair the Raspberry Pi">
            {code ? (
              <div className="space-y-2">
                <p className="font-mono text-2xl font-semibold tracking-widest">
                  {code}
                </p>
                <p className="text-muted-foreground text-sm">
                  Good for 10 minutes, and usable once. On the Pi, run:
                </p>
                <code className="bg-muted block rounded-md px-3 py-2 font-mono text-xs">
                  printkit-bridge pair {code}
                </code>
                <p className="text-muted-foreground text-sm">
                  Code expired or already used?
                </p>
                <Button
                  onClick={onPairingCode}
                  disabled={busy}
                  size="sm"
                  variant="outline"
                >
                  {busy ? "Working…" : "Show a new code"}
                </Button>
              </div>
            ) : (
              <Button onClick={onPairingCode} disabled={busy} size="sm">
                {busy ? "Working…" : "Show a pairing code"}
              </Button>
            )}
            <p className="text-muted-foreground text-sm">
              The{" "}
              <TextLink href="/guides/bluetooth-printers#pi">
                Raspberry Pi steps in the guide
              </TextLink>{" "}
              cover the install.
            </p>
          </Step>
        )}

        <Step number={3} title="Check it is connected">
          <WaitingForPrinter locationId={locationId} connector="bridge" />
        </Step>
      </Steps>
    </div>
  );
}
