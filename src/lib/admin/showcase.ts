import { createServiceClient } from "@/lib/supabase/server";

export type ShowcaseVendorsTable = {
  Row: { vendor_id: string; label: string; added_at: string };
  Insert: never;
  Update: never;
  Relationships: [];
};

export type ShowcaseAccount = { vendorId: string; label: string };

export type ShowcaseListResult =
  { status: "ok"; accounts: ShowcaseAccount[] } | { status: "failed" };

// The app can deploy before the owner runs the migration; that is not a fault.
const MISSING_TABLE = ["PGRST205", "42P01"];

export async function listShowcaseVendors(): Promise<ShowcaseListResult> {
  try {
    const service = await createServiceClient();
    const { data, error } = await service
      .from("showcase_vendors")
      .select("vendor_id, label")
      .order("added_at", { ascending: true });
    if (error) {
      if (MISSING_TABLE.includes(error.code))
        return { status: "ok", accounts: [] };
      console.error("showcase account list failed", error.message);
      return { status: "failed" };
    }
    return {
      status: "ok",
      accounts: data.map((row) => ({
        vendorId: row.vendor_id,
        label: row.label,
      })),
    };
  } catch (err) {
    console.error("showcase account list failed", err);
    return { status: "failed" };
  }
}

/** Fails closed: any error reads as "not a showcase account". */
export async function isShowcaseVendor(vendorId: string): Promise<boolean> {
  try {
    const service = await createServiceClient();
    const { data, error } = await service
      .from("showcase_vendors")
      .select("vendor_id")
      .eq("vendor_id", vendorId)
      .maybeSingle();
    if (error && !MISSING_TABLE.includes(error.code))
      console.error("showcase account check failed", error.message);
    return !error && data !== null;
  } catch (err) {
    console.error("showcase account check failed", err);
    return false;
  }
}
