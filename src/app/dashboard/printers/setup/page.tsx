import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getPrinterByLocation } from "@/lib/printers";
import { hasDeviceCredential } from "@/lib/device-credentials";
import { getVendorSession } from "@/lib/vendor-session";
import { listActiveLocations } from "@/lib/print-locations";
import { catalogName, getCatalogEntry } from "@/lib/printer-catalog";
import { PageContainer, PageHeader } from "@merqo/ui";
import { PrintersBackLink } from "@/components/printers-back-link";
import { CloudPollSetup, VendorCloudSetup, BridgeSetup } from "./setup-wizard";

export const metadata: Metadata = {
  title: "Set up a printer",
};

export default async function PrinterSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string; model?: string }>;
}) {
  const { user } = await getVendorSession();
  const [locations, { location, model }] = await Promise.all([
    listActiveLocations(user.id),
    searchParams,
  ]);

  const booth = locations.find((item) => item.id === location);
  const entry = model ? getCatalogEntry(model) : null;
  // A stale or mistyped booth link is a dead end for a vendor on a phone;
  // the add-printer page lists the booths they can actually use.
  if (!booth) redirect("/dashboard/printers/new");
  if (!entry) notFound();

  let addressMade = false;
  if (entry.connector === "cloud_poll" && entry.id !== "virtual") {
    const printer = await getPrinterByLocation(booth.id);
    addressMade =
      printer?.catalog_id === entry.id &&
      (await hasDeviceCredential(printer.id));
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

      <div>
        {entry.connector === "cloud_poll" && (
          <CloudPollSetup
            entry={entry}
            locationId={booth.id}
            addressMade={addressMade}
          />
        )}
        {entry.connector === "vendor_cloud" && (
          <VendorCloudSetup entry={entry} locationId={booth.id} />
        )}
        {entry.connector === "bridge" && (
          <BridgeSetup locationId={booth.id} boothRef={booth.source_ref} />
        )}
      </div>
    </PageContainer>
  );
}
