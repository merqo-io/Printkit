import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { EmptyState, PageHeader } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { PrintersBackLink } from "@/components/printers-back-link";
import { getVendorSession } from "@/lib/vendor-session";
import { listActiveLocations } from "@/lib/print-locations";
import { getPrinterByLocation, printerState } from "@/lib/printers";
import { getCatalogEntry } from "@/lib/printer-catalog";
import { stickerTemplateSchema } from "@/lib/sticker-template";
import { StickerDesigner } from "./sticker-designer";
import { signLogoUrls } from "./logo-urls";
import type { DesignerPrinter } from "./printer-fit-notice";

export const metadata: Metadata = {
  title: "Label design",
};

function designerPrinter(
  row: NonNullable<Awaited<ReturnType<typeof getPrinterByLocation>>>,
): DesignerPrinter {
  const entry = getCatalogEntry(row.catalog_id);
  return {
    model: entry?.model ?? "printer",
    connector: row.connector,
    labelWidthMm: Number(row.label_width_mm),
    labelHeightMm: Number(row.label_height_mm),
    dpi: entry?.dpi,
    offline:
      printerState(row.last_seen_at, new Date(), row.catalog_id) !== "online",
  };
}

function NoBoothState() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        responsive
        eyebrow="Printers"
        title="Label design"
        back={<PrintersBackLink />}
      />
      <EmptyState
        title="No booth to design for yet"
        description="Turn on printing for a booth in QKit, then come back to design its label."
        primaryAction={
          <Button asChild>
            <Link href="/dashboard">Back to overview</Link>
          </Button>
        }
      />
    </div>
  );
}

export default async function DesignerPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string }>;
}) {
  const { user, supabase } = await getVendorSession();
  const [locations, params] = await Promise.all([
    listActiveLocations(user.id),
    searchParams,
  ]);
  // Without ?location the first booth opens, with a picker for the others, so
  // a vendor with several booths never lands on a 404.
  const location = params.location
    ? locations.find((item) => item.id === params.location)
    : locations[0];
  if (!location && !params.location) {
    return <NoBoothState />;
  }
  if (!location) notFound();
  const { data, error } = await supabase
    .from("sticker_templates")
    .select("design")
    .eq("location_id", location.id)
    .eq("active", true)
    .maybeSingle();
  if (error) throw new Error("Could not load sticker design");
  const initial = data ? stickerTemplateSchema.safeParse(data.design) : null;
  if (initial && !initial.success)
    throw new Error("Stored sticker design is invalid");
  const logoUrls = await signLogoUrls(supabase.storage, initial?.data);
  const printerRow = await getPrinterByLocation(location.id);
  const printer = printerRow ? designerPrinter(printerRow) : undefined;
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        responsive
        eyebrow="Printers"
        title="Label design"
        back={<PrintersBackLink />}
        description={`Design a label for ${location.label}.`}
      />
      {locations.length > 1 && (
        <nav aria-label="Booths" className="flex flex-wrap gap-2">
          {locations.map((item) => (
            <Button
              key={item.id}
              asChild
              size="sm"
              variant={item.id === location.id ? "default" : "outline"}
            >
              <Link
                href={`/dashboard/printers/designer?location=${item.id}`}
                aria-current={item.id === location.id ? "page" : undefined}
              >
                {item.label}
              </Link>
            </Button>
          ))}
        </nav>
      )}
      <StickerDesigner
        key={location.id}
        locationId={location.id}
        initialTemplate={initial?.data}
        initialLogoUrls={logoUrls}
        printer={printer}
      />
    </div>
  );
}
