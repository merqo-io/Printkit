"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LiveRegion, usePolling } from "@merqo/ui";
import { AlertDescription, AlertTitle, Button } from "@merqo/ui/primitives";
import { TextLink } from "@/components/text-link";
import { WarningNotice } from "@/components/warning-notice";
import type { CatalogEntry } from "@/lib/printer-catalog";
import { readPrinterState } from "./actions";
import { TestPrintButton } from "../test-print-button";
import { useBridge } from "../../bridge/bridge-context";
import { checkSession } from "../../bridge/bridge-helpers";

export { Step, Steps } from "@/components/steps";

const POLL_MS = 4000;
/** Long enough for a printer to restart and check in before advice appears. */
const SLOW_MS = 120_000;
/** One dropped request on a phone is not worth telling the vendor about. */
const FAILED_READS = 3;

/** Feie printers never check in, so there is nothing to wait for. */
type Waitable = Exclude<CatalogEntry["connector"], "vendor_cloud">;

const ADVICE: Record<Waitable, React.ReactNode> = {
  cloud_poll: (
    <>
      <p>Check the printer is on and on the same Wi-Fi.</p>
      <p>Check the whole address is pasted, then restart the printer.</p>
    </>
  ),
  bridge: (
    <>
      <p>
        Keep the PrintKit tab open on the helper device and press Connect
        printer.
      </p>
      <p>
        On a Pi, run the status command in the{" "}
        <TextLink href="/guides/bluetooth-printers#pi">guide</TextLink>.
      </p>
    </>
  ),
};

/**
 * Waits for the printer to say hello, so a vendor sees the connection land
 * instead of refreshing and guessing.
 */
export function WaitingForPrinter({
  locationId,
  connector = "cloud_poll",
  timed = true,
  onOnline,
}: {
  locationId: string;
  connector?: Waitable;
  /** False while there is nothing the printer could connect with yet. */
  timed?: boolean;
  onOnline?: () => void;
}) {
  const [state, setState] = useState<"online" | "offline" | "not_set_up">(
    "not_set_up",
  );
  const [failedReads, setFailedReads] = useState(0);
  const [slow, setSlow] = useState(false);
  const online = state === "online";
  const { state: bridge } = useBridge();
  const bridgeState = useRef(bridge);

  useEffect(() => {
    bridgeState.current = bridge;
  }, [bridge]);

  useEffect(() => {
    if (!timed) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [timed]);

  usePolling(
    async () => {
      try {
        // A signed-out or unaccepted-terms server action redirects, which
        // unmounts the dashboard layout and drops this tab's Bluetooth printer.
        if (
          bridgeState.current === "connected" &&
          (await checkSession({ gate: true })) !== "ok"
        ) {
          throw new Error("session not confirmed");
        }
        const next = await readPrinterState(locationId);
        setState(next);
        setFailedReads(0);
        if (next === "online") onOnline?.();
      } catch (err: unknown) {
        console.error("Could not read the printer state", err);
        setFailedReads((count) => count + 1);
      }
    },
    { intervalMs: POLL_MS, enabled: !online },
  );

  let sentence =
    "Waiting for your printer to connect. This page updates by itself.";
  if (online) {
    sentence = "Connected. Your next order will print here.";
  } else if (failedReads >= FAILED_READS) {
    sentence = "Could not check the printer. Check your internet connection.";
  }

  return (
    <div className="space-y-3">
      <LiveRegion message={sentence} />
      <div className="flex flex-wrap items-center gap-3">
        {/* The live region already gives screen readers this sentence. */}
        <p
          aria-hidden="true"
          className={
            online
              ? "text-success-text text-sm font-medium"
              : "text-muted-foreground text-sm"
          }
        >
          {sentence}
        </p>
        {online && (
          <>
            <TestPrintButton locationId={locationId} />
            <Button asChild variant="outline">
              <Link href="/dashboard/printers">Back to printers</Link>
            </Button>
            <Button asChild variant="outline">
              <Link
                href={`/dashboard/printers/designer?location=${encodeURIComponent(locationId)}`}
              >
                Design label
              </Link>
            </Button>
          </>
        )}
      </div>
      {slow && !online && (
        <WarningNotice>
          <AlertTitle className="text-warning-text">
            Still not connected
          </AlertTitle>
          <AlertDescription className="space-y-2">
            {ADVICE[connector]}
          </AlertDescription>
        </WarningNotice>
      )}
    </div>
  );
}
