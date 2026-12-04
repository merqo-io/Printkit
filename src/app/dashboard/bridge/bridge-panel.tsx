"use client";

import { Button } from "@merqo/ui/primitives";
import { BridgeConnect } from "./bridge-connect";
import { useBridge } from "./bridge-provider";

/**
 * A booth's Bluetooth printer on the dedicated page: the shared connect
 * control plus the test and calibration prints that only make sense while
 * this booth is connected.
 */
export function BridgePanel({
  locationId,
  label = null,
}: {
  locationId: string;
  label?: string | null;
}) {
  const { state, booth, testPrinting, testPrint } = useBridge();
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
