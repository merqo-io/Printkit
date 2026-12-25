import type { Metadata } from "next";
import Link from "next/link";
import { getVendorSession } from "@/lib/vendor-session";
import { listLocationPrinterSummaries } from "@/lib/location-printer-summaries";
import { getCatalogEntry } from "@/lib/printer-catalog";
import { locationRowId } from "@/lib/manage-url";
import { PageContainer, PageHeader } from "@merqo/ui";
import { LabelsPlanNotice } from "@/components/labels-plan-notice";
import { Panel } from "@/components/panel";
import {
  SetupStepsEmpty,
  boothPrintingSteps,
  safeQkitUrl,
} from "@/components/setup-steps-empty";
import { TextLink } from "@/components/text-link";
import { PrinterOfflineHint } from "@/components/printer-offline-hint";
import { PrinterStatusRow } from "@/components/printer-status-row";
import { Button } from "@merqo/ui/primitives";
import { AutoRefresh } from "../auto-refresh";
import { PrinterActions } from "./printer-actions";
import { PrinterHeadline } from "./printer-headline";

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

// A dev-only model is never offered to vendors, so it gets no "new model" badge.
function isSettledModel(catalogId: string): boolean {
  const entry = getCatalogEntry(catalogId);
  return !!entry && (entry.hardwareVerified || entry.devOnly);
}

export default async function PrintersPage() {
  const { user } = await getVendorSession();
  const qkitUrl = process.env.NEXT_PUBLIC_QKIT_URL || null;
  const [rows, planNotice] = await Promise.all([
    listLocationPrinterSummaries(user.id),
    LabelsPlanNotice({ vendorId: user.id }),
  ]);
  const qkitHref = safeQkitUrl(process.env.NEXT_PUBLIC_QKIT_URL);

  return (
    <PageContainer>
      <AutoRefresh />
      <PageHeader
        responsive
        title="Printers"
        description="One printer per booth. New orders print by themselves once a booth has a printer that is online."
      />

      {planNotice && <div className="mb-4">{planNotice}</div>}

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
          steps={boothPrintingSteps(qkitUrl ?? undefined, user.email)}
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
              {printer ? (
                <PrinterActions
                  locationId={location.id}
                  boothLabel={location.label}
                  catalogId={printer.catalog_id}
                  connector={printer.connector}
                  offline={state === "offline"}
                  headline={
                    <PrinterHeadline
                      label={location.label}
                      printerName={printer.display_name}
                      connectorLabel={
                        CONNECTOR_LABEL[printer.connector] ?? printer.connector
                      }
                      verified={isSettledModel(printer.catalog_id)}
                      state={state}
                      lastSeenAt={printer.last_seen_at}
                    />
                  }
                  offlineHint={
                    state === "offline" ? (
                      <PrinterOfflineHint
                        className="text-muted-foreground text-sm"
                        printer={printer}
                        {...(!getCatalogEntry(printer.catalog_id)?.devOnly && {
                          href: setupStepsHref(location.id, printer.catalog_id),
                          linkLabel: "View setup steps",
                        })}
                      />
                    ) : null
                  }
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                  <PrinterStatusRow
                    label={location.label}
                    printerName={null}
                    state={state}
                    lastSeenAt={null}
                  />
                  <Button asChild size="sm" className="min-h-11 md:min-h-0">
                    <Link
                      href={`/dashboard/printers/new?location=${encodeURIComponent(
                        location.id,
                      )}`}
                    >
                      Choose a printer
                    </Link>
                  </Button>
                </div>
              )}
            </Panel>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
