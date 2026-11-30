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
} as const;

/**
 * Payload for a test label. With a saved design it carries the same frozen
 * snapshot `create_label_batch` puts on a real order, so the renderer draws
 * the design; without one (or if it no longer validates) it is the plain
 * default label.
 */
export async function buildTestPrintPayload(
  service: Service,
  vendorId: string,
  locationId: string,
  printerName: string,
): Promise<Json> {
  const fallback: Json = {
    customer_name: printerName || "Test print",
    order_number: "TEST",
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
    return fallback;
  }
  const design = data ? stickerTemplateSchema.safeParse(data.design) : null;
  if (!design?.success) return fallback;

  const { data: location } = await service
    .from("print_locations")
    .select("label")
    .eq("id", locationId)
    .eq("vendor_id", vendorId)
    .maybeSingle();
  return {
    ...SAMPLE_ORDER,
    booth_name: location?.label ?? "",
    [STICKER_SNAPSHOT_KEY]: design.data,
  };
}
