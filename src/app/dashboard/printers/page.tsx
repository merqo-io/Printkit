import type { Metadata } from "next";
import Link from "next/link";
import { getVendorSession } from "@/lib/vendor-session";
import { listLocationPrinterSummaries } from "@/lib/location-printer-summaries";
import { getCatalogEntry } from "@/lib/printer-catalog";
import { locationRowId } from "@/lib/manage-url";
import { PageHeader } from "@merqo/ui";
import { Panel } from "@/components/panel";
import {
  SetupStepsEmpty,
  boothPrintingSteps,
  safeQkitUrl,
} from "@/components/setup-steps-empty";
import { TextLink } from "@/components/text-link";
import { PrinterOfflineHint } from "@/components/printer-offline-hint";
import { PrinterStatusRow } from "@/components/printer-status-row";
import { Badge } from "@merqo/ui/primitives";
import { Button } from "@merqo/ui/primitives";
import { AutoRefresh } from "../auto-refresh";
import { PrinterActions } from "./printer-actions";

export const metadata: Metadata = {
  title: "Printers",
};

const CONNECTOR_LABEL: Record<string, string> = {
  cloud_poll: "Cloud printer",
  vendor_cloud: "4G printer",
  bridge: "Bluetooth printer with a helper device",
};

function setupStepsHref(locationId: string, catalogId: string): string {
  return `/dashboard/printers/setup?location=${encodeURIComponent(
    locationId,
  )}&model=${encodeURIComponent(catalogId)}`;
}

export default async function PrintersPage() {
  const { user } = await getVendorSession();
  const qkitUrl = process.env.NEXT_PUBLIC_QKIT_URL || null;
  const rows = await listLocationPrinterSummaries(user.id);
  const qkitHref = safeQkitUrl(process.env.NEXT_PUBLIC_QKIT_URL);

  return (
    <div className="mx-auto max-w-lg md:max-w-4xl">
      <AutoRefresh />
      <PageHeader
        responsive
        eyebrow="Printers"
        title="Printers"
        description="One printer per booth. New orders print by themselves once a booth has a printer that is online."
      />

      {rows.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-muted-foreground min-w-0 flex-1 text-sm">
            Booths come from <TextLink href={qkitHref}>QKit</TextLink>. To add
            or remove one, turn printing on or off for it in QKit.
          </p>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="min-h-11 md:min-h-0"
          >
            <a href={qkitHref}>Add a booth in QKit</a>
          </Button>
        </div>
      )}

      {rows.length === 0 ? (
        <SetupStepsEmpty
          heading="No booths are ready to print yet."
          steps={boothPrintingSteps(qkitUrl ?? undefined)}
        />
      ) : (
        <ul className="space-y-3">
          {rows.map(({ location, printer, state }) => (
            <Panel
              as="li"
              key={location.id}
              id={locationRowId(location.id)}
              className="target:ring-ring scroll-mt-4 target:ring-2"
            >
              <PrinterStatusRow
                label={location.label}
                printerName={printer?.display_name ?? null}
                state={state}
                lastSeenAt={printer?.last_seen_at ?? null}
              />

              {state === "offline" && printer && (
                <PrinterOfflineHint
                  className="text-muted-foreground mt-3 text-sm"
                  printer={printer}
                  href={setupStepsHref(location.id, printer.catalog_id)}
                  linkLabel="View setup steps"
                />
              )}

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4">
                {printer ? (
                  <>
                    <span className="text-muted-foreground text-sm">
                      {CONNECTOR_LABEL[printer.connector] ?? printer.connector}
                    </span>
                    {!getCatalogEntry(printer.catalog_id)?.hardwareVerified && (
                      <Badge variant="outline">
                        New model, still being checked
                      </Badge>
                    )}
                    <span className="grow" />
                    <PrinterActions
                      locationId={location.id}
                      boothLabel={location.label}
                      catalogId={printer.catalog_id}
                      connector={printer.connector}
                      offline={state === "offline"}
                    />
                  </>
                ) : (
                  <Button asChild size="sm" className="min-h-11 md:min-h-0">
                    <Link
                      href={`/dashboard/printers/new?location=${encodeURIComponent(
                        location.id,
                      )}`}
                    >
                      Choose a printer
                    </Link>
                  </Button>
                )}
              </div>
            </Panel>
          ))}
        </ul>
      )}
    </div>
  );
}
