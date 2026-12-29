import { STICKER_SNAPSHOT_KEY } from "@/lib/render-sticker-label";
import { stickerTemplateSchema } from "@/lib/sticker-template";
import type { createServiceClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/types";

type Service = Awaited<ReturnType<typeof createServiceClient>>;

/** Sample order shown on a test label, so a design is judged with real-looking text. */
const SAMPLE_ORDER = {
  order_number: "001",
  customer_name: "Alex",
  item_name: "Kopi",
  item_options: "O (black)\nHot\nNormal sugar",
  label_index: "1",
  label_total: "3",
  // Real orders carry one, and both the default label and a design print it.
  queue_position: 4,
} as const;

/**
 * Payload for a test label. With a saved design it carries the same frozen
 * snapshot `create_label_batch` puts on a real order, so the renderer draws
 * the design; without one it is the plain default label. `designIgnored` is
 * true when a design exists but could not be read or no longer validates, so
 * the vendor is told the default label is not their design.
 */
export async function buildTestPrintPayload(
  service: Service,
  vendorId: string,
  locationId: string,
  printerName: string,
): Promise<{ payload: Json; designIgnored: boolean }> {
  const fallback: Json = {
    customer_name: printerName || "Test print",
    order_number: "TEST",
    queue_position: SAMPLE_ORDER.queue_position,
  };
  const { data, error } = await service
    .from("sticker_templates")
    .select("design")
    .eq("location_id", locationId)
    .eq("vendor_id", vendorId)
    .eq("active", true)
    .maybeSingle();
  if (error) {
    console.error("test print: design read failed", error.message);
    return { payload: fallback, designIgnored: true };
  }
  if (!data) return { payload: fallback, designIgnored: false };
  if (!stickerTemplateSchema.safeParse(data.design).success) {
    return { payload: fallback, designIgnored: true };
  }

  const { data: location, error: locationError } = await service
    .from("print_locations")
    .select("label")
    .eq("id", locationId)
    .eq("vendor_id", vendorId)
    .maybeSingle();
  if (locationError) {
    console.error("test print: booth label read failed", locationError.message);
  }
  return {
    // The raw saved JSON, as create_label_batch freezes it, not the parsed copy.
    payload: {
      ...SAMPLE_ORDER,
      booth_name: location?.label ?? "",
      [STICKER_SNAPSHOT_KEY]: data.design,
    },
    designIgnored: false,
  };
}
