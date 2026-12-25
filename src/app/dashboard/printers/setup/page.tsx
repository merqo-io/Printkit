import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getPrinterByLocation, type PrinterRow } from "@/lib/printers";
import { hasDeviceCredential } from "@/lib/device-credentials";
import { getVendorSession } from "@/lib/vendor-session";
import { listActiveLocations } from "@/lib/print-locations";
import { catalogName, getCatalogEntry } from "@/lib/printer-catalog";
import { PageContainer, PageHeader } from "@merqo/ui";
import { LabelsPlanNotice } from "@/components/labels-plan-notice";
import { PrintersBackLink } from "@/components/printers-back-link";
import { CloudPollSetup, VendorCloudSetup, BridgeSetup } from "./setup-wizard";
import type { Replacing } from "./replace-confirm";

export const metadata: Metadata = {
  title: "Set up a printer",
};

/** Null unless the booth has a printer of another model than the one chosen. */
function replacementFor(
  printer: PrinterRow | null,
  catalogId: string,
  boothLabel: string,
): Replacing | null {
  if (!printer || printer.catalog_id === catalogId) return null;
  const current = getCatalogEntry(printer.catalog_id);
  return {
    id: printer.id,
    name: current ? catalogName(current) : printer.display_name,
    connector: printer.connector,
    boothLabel,
  };
}

export default async function PrinterSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string; model?: string }>;
}) {
  const { user } = await getVendorSession();
  const [locations, { location, model }, planNotice] = await Promise.all([
    listActiveLocations(user.id),
    searchParams,
    LabelsPlanNotice({ vendorId: user.id }),
  ]);

  const booth = locations.find((item) => item.id === location);
  const entry = model ? getCatalogEntry(model) : null;
  // A stale or mistyped booth link is a dead end for a vendor on a phone;
  // the add-printer page lists the booths they can actually use.
  if (!booth) redirect("/dashboard/printers/new");
  if (!entry || entry.devOnly) notFound();

  let cloudState: "none" | "address_made" | "seen" = "none";
  let lastSeenAt: string | null = null;
  const printer = await getPrinterByLocation(booth.id);
  const replacing = replacementFor(printer, entry.id, booth.label);
  if (entry.connector === "cloud_poll") {
    if (
      printer?.catalog_id === entry.id &&
      (await hasDeviceCredential(printer.id))
    ) {
      lastSeenAt = printer.last_seen_at;
      cloudState = lastSeenAt ? "seen" : "address_made";
    }
  }

  return (
    <PageContainer width="form">
      <PageHeader
        responsive
        eyebrow="Printers"
        back={<PrintersBackLink />}
        title={`Set up the ${catalogName(entry)}`}
        description={`Labels for ${booth.label}, ${entry.defaultLabelMm.width} mm by ${entry.defaultLabelMm.height} mm.`}
      />

      {planNotice && <div className="mb-4">{planNotice}</div>}

      <div>
        {entry.connector === "cloud_poll" && (
          <CloudPollSetup
            entry={entry}
            locationId={booth.id}
            cloudState={cloudState}
            lastSeenAt={lastSeenAt}
            replacing={replacing}
          />
        )}
        {entry.connector === "vendor_cloud" && (
          <VendorCloudSetup
            entry={entry}
            locationId={booth.id}
            replacing={replacing}
          />
        )}
        {entry.connector === "bridge" && (
          <BridgeSetup
            locationId={booth.id}
            boothRef={booth.source_ref}
            replacing={replacing}
          />
        )}
      </div>
    </PageContainer>
  );
}
