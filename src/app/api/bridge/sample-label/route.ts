import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerClient } from "@/lib/supabase/server";
import { getPrinterByLocation } from "@/lib/printers";
import { buildB1CalibrationLabel, buildLabelLayout } from "@/lib/label-layout";
import { rasterizeLayout } from "@/lib/label-raster";
import { getCatalogEntry } from "@/lib/printer-catalog";
import {
  renderSnapshotLabel,
  STICKER_SNAPSHOT_KEY,
} from "@/lib/render-sticker-label";

const querySchema = z.object({
  location: z.uuid(),
  sample: z.literal("b1-40x60").optional(),
});

/** The booth's active saved design with sample order values; null without one. */
async function renderSavedDesign({
  supabase,
  vendorId,
  location,
  size,
  dpi,
}: {
  supabase: Awaited<ReturnType<typeof createServerClient>>;
  vendorId: string;
  location: { id: string; label: string };
  size: { widthMm: number; heightMm: number };
  dpi: number;
}): Promise<Buffer | null> {
  const { data: saved, error } = await supabase
    .from("sticker_templates")
    .select("design")
    .eq("location_id", location.id)
    .eq("active", true)
    .maybeSingle();
  if (error) console.error("sample label: design read failed", error.message);
  if (!saved) return null;
  return renderSnapshotLabel(
    {
      customer_name: "Test",
      order_number: "0000",
      item_name: "Sample item",
      item_options: "Sample option",
      label_index: "1",
      label_total: "1",
      queue_position: 1,
      [STICKER_SNAPSHOT_KEY]: saved.design,
    },
    {
      dpi,
      owner: { vendorId, locationId: location.id },
      fitTo: size,
      boothFallback: location.label,
    },
  );
}

/**
 * A sample label at a booth's own label size, for the test print during
 * setup. It renders the way a real order does, from the booth's active saved
 * design or else the default layout, so what a vendor checks is what an order
 * will produce.
 */
export async function GET(request: Request) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    location: url.searchParams.get("location") ?? undefined,
    sample: url.searchParams.get("sample") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Unknown booth" }, { status: 400 });
  }

  const { data: location } = await supabase
    .from("print_locations")
    .select("id, label")
    .eq("id", parsed.data.location)
    .maybeSingle();
  if (!location) {
    return NextResponse.json({ error: "Unknown booth" }, { status: 404 });
  }

  const printer = await getPrinterByLocation(location.id);
  const dpi = printer ? (getCatalogEntry(printer.catalog_id)?.dpi ?? 203) : 203;
  const size = {
    widthMm: Number(printer?.label_width_mm ?? 50),
    heightMm: Number(printer?.label_height_mm ?? 30),
  };
  const png =
    parsed.data.sample === "b1-40x60"
      ? await rasterizeLayout(buildB1CalibrationLabel(), dpi)
      : ((await renderSavedDesign({
          supabase,
          vendorId: user.id,
          location,
          size,
          dpi,
        })) ??
        (await rasterizeLayout(
          buildLabelLayout(
            { customer_name: "Test", order_number: "0000" },
            size,
          ),
          dpi,
        )));

  return new Response(new Uint8Array(png), {
    status: 200,
    headers: { "content-type": "image/png", "cache-control": "no-store" },
  });
}
