"use client";

import { BoothSwitcher, type Booth } from "./booth-switcher";
import { PrinterStatusPill } from "./print-status";
import { useOfflineRecheck } from "./use-offline-recheck";

/** Booth and printer status for the page header's title row; wraps under the title on phones. */
export function DesignerHeaderStatus({
  booths,
  locationId,
  hasPrinter,
  offline,
}: {
  booths: Booth[];
  locationId: string;
  hasPrinter: boolean;
  offline: boolean;
}) {
  const { recheck, checking } = useOfflineRecheck(offline);
  const current = booths.find((booth) => booth.id === locationId);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      {booths.length > 1 ? (
        <BoothSwitcher booths={booths} currentId={locationId} />
      ) : (
        current && (
          <span
            data-testid="booth-name"
            title={current.label}
            className="max-w-48 truncate text-sm font-medium"
          >
            {current.label}
          </span>
        )
      )}
      {(booths.length > 1 || current) && (
        <span aria-hidden="true" className="text-muted-foreground">
          ·
        </span>
      )}
      <PrinterStatusPill
        hasPrinter={hasPrinter}
        offline={offline}
        onCheckAgain={hasPrinter && offline ? recheck : undefined}
        checking={checking}
      />
    </div>
  );
}
