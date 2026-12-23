"use client";

import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  AlertTitle,
  Button,
} from "@merqo/ui/primitives";
import { FormError } from "@merqo/ui";
import { BridgeConnect } from "./bridge-connect";
import { useBridge } from "./bridge-provider";
import { BridgeNotice } from "./bridge-notice";

/**
 * A booth's Bluetooth printer on the dedicated page: the shared connect
 * control plus the test and calibration prints that only make sense while
 * this booth is connected.
 */
export function BridgePanel({
  locationId,
  label = null,
  dryRun = false,
}: {
  locationId: string;
  label?: string | null;
  dryRun?: boolean;
}) {
  const {
    state,
    booth,
    testPrinting,
    testPrint,
    dryRun: running,
  } = useBridge();
  if (dryRun || running) {
    return <DryRunPanel locationId={locationId} label={label} />;
  }
  const connected = booth?.locationId === locationId && state === "connected";

  return (
    <div className="space-y-6">
      <BridgeConnect locationId={locationId} label={label} />
      {connected && (
        <div className="space-y-3">
          <Button
            variant="outline"
            onClick={() => testPrint()}
            disabled={testPrinting}
          >
            {testPrinting ? "Printing test…" : "Print test"}
          </Button>
          <div className="space-y-2 border-t pt-4">
            <p className="text-sm font-medium">40 × 60 mm sample</p>
            <p className="text-muted-foreground text-sm">
              Preview the sample before printing one label. The roll width is
              assumed to be 40 mm.
            </p>
            <a
              className="text-sm underline"
              href={`/api/bridge/sample-label?location=${encodeURIComponent(locationId)}&sample=b1-40x60`}
              target="_blank"
              rel="noreferrer"
            >
              Open sample preview
            </a>
            <div>
              <Button
                variant="outline"
                onClick={() => testPrint("b1-40x60")}
                disabled={testPrinting}
              >
                Print one 40 × 60 mm sample
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DryRunPanel({
  locationId,
  label,
}: {
  locationId: string;
  label: string | null;
}) {
  const { state, booth, connectDryRun, disconnect, dryRunLabels, error } =
    useBridge();
  const mine = booth?.locationId === locationId;
  const active = mine && state === "connected";

  return (
    <div className="space-y-6">
      <Alert>
        <AlertTitle>Dry run is on</AlertTitle>
        <AlertDescription>
          This works on real orders. Each order it claims is marked printed and
          the kit is notified, but no label comes out of a printer.
        </AlertDescription>
      </Alert>
      {mine && state === "error" && error && <FormError message={error} />}
      {active && <BridgeNotice />}
      {active ? (
        <Button variant="outline" onClick={disconnect}>
          Stop dry run
        </Button>
      ) : (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button disabled={mine && state === "connecting"}>
              Start dry run
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Start a dry run?</AlertDialogTitle>
              <AlertDialogDescription>
                Real orders waiting at this booth will be marked printed and the
                kit will be told they were printed, but nothing is printed.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => connectDryRun(locationId, label)}
              >
                Start dry run
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      {dryRunLabels.length > 0 && (
        <ul className="flex flex-wrap gap-4">
          {dryRunLabels.map((entry) => (
            <li key={entry.jobId} className="space-y-1">
              {/* eslint-disable-next-line @next/next/no-img-element -- local data URL */}
              <img
                src={entry.url}
                alt="Rendered label"
                className="max-h-64 border"
              />
              <p className="text-muted-foreground text-xs">
                Job {entry.jobId.slice(0, 8)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
