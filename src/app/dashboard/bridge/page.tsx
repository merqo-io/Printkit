import type { Metadata } from "next";
import { getVendorSession } from "@/lib/vendor-session";
import { listActiveLocations } from "@/lib/print-locations";
import { PageHeader } from "@merqo/ui";
import { PrintersBackLink } from "@/components/printers-back-link";
import { Panel } from "@/components/panel";
import {
  SetupStepsEmpty,
  boothPrintingSteps,
} from "@/components/setup-steps-empty";
import { BridgePanel } from "./bridge-panel";
import { BridgeLocationGate } from "./bridge-location-gate";

export const metadata: Metadata = {
  title: "Connect a Bluetooth printer",
};

function BridgeBody({
  locations,
  preselectedLocationId,
  dryRun,
  email,
}: {
  locations: { id: string; label: string }[];
  preselectedLocationId: string | null;
  dryRun: boolean;
  email?: string;
}) {
  if (locations.length === 0) {
    return (
      <SetupStepsEmpty
        heading="No booths are ready to print yet."
        steps={boothPrintingSteps(process.env.NEXT_PUBLIC_QKIT_URL, email)}
      />
    );
  }
  const resolvedId =
    preselectedLocationId ?? (locations.length === 1 ? locations[0].id : null);
  if (resolvedId) {
    const label = locations.find((loc) => loc.id === resolvedId)?.label ?? null;
    return (
      <BridgePanel locationId={resolvedId} label={label} dryRun={dryRun} />
    );
  }
  return <BridgeLocationGate locations={locations} />;
}

export default async function BridgePage({
  searchParams,
}: {
  // booth = a location's source_ref; skips the picker when it matches.
  // dryrun=1 is a non-production check: it marks real orders printed.
  searchParams: Promise<{ booth?: string; dryrun?: string }>;
}) {
  const { user } = await getVendorSession();
  const [locations, { booth, dryrun }] = await Promise.all([
    listActiveLocations(user.id),
    searchParams,
  ]);
  const preselectedLocationId = booth
    ? (locations.find((loc) => loc.source_ref === booth)?.id ?? null)
    : null;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        responsive
        eyebrow="Printers"
        title="Connect a Bluetooth printer"
        back={<PrintersBackLink />}
        description="On the phone, tablet or computer next to your printer, press Connect printer. You can move around PrintKit while it stays connected; reloading or closing this tab disconnects it."
      />
      <Panel>
        <BridgeBody
          locations={locations}
          preselectedLocationId={preselectedLocationId}
          email={user.email}
          dryRun={dryrun === "1" && process.env.VERCEL_ENV !== "production"}
        />
      </Panel>
    </div>
  );
}
