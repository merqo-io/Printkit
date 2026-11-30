import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";

/**
 * Whether the vendor has saved a label design for any booth. A read failure
 * counts as designed so a database hiccup never nags the vendor to start over.
 */
export async function hasStickerDesign(
  supabase: SupabaseClient<Database, "printkit">,
  vendorId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("sticker_templates")
    .select("id")
    .eq("vendor_id", vendorId)
    .eq("active", true)
    .limit(1);

  if (error) {
    console.error("hasStickerDesign failed", error.message);
    return true;
  }
  return (data ?? []).length > 0;
}
