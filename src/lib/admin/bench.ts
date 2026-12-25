import type { ActionResult } from "@merqo/ui/kit-api";
import { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

export const BENCH_LABEL_MAX = 128;

export type BenchBooth = { id: string; label: string; createdAt: string };

export type BenchListResult =
  { status: "ok"; booths: BenchBooth[] } | { status: "failed" };

export const BOOTH_NOT_FOUND = "Booth not found. Reload the page.";

const COULD_NOT = {
  rename: "Could not rename the booth. Try again.",
  delete: "Could not delete the booth. Try again.",
};

const fail = (error: string) => ({ success: false as const, error });

export async function listBenchBooths(
  adminId: string,
): Promise<BenchListResult> {
  try {
    const service = await createServiceClient();
    const { data, error } = await service
      .from("print_locations")
      .select("id, label, created_at")
      .eq("vendor_id", adminId)
      .eq("source_kit", BENCH_SOURCE_KIT)
      .order("created_at", { ascending: true });
    if (error) {
      console.error("bench booth list failed", error.message);
      return { status: "failed" };
    }
    return {
      status: "ok",
      booths: data.map((row) => ({
        id: row.id,
        label: row.label,
        createdAt: row.created_at,
      })),
    };
  } catch (err) {
    console.error("bench booth list failed", err);
    return { status: "failed" };
  }
}

/**
 * Read before the audit row is written, so a foreign or missing id leaves none.
 */
export async function findBenchBooth(
  adminId: string,
  id: string,
  intent: keyof typeof COULD_NOT,
): Promise<ActionResult<{ label: string }>> {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("print_locations")
    .select("label")
    .eq("id", id)
    .eq("vendor_id", adminId)
    .eq("source_kit", BENCH_SOURCE_KIT)
    .maybeSingle();
  if (error) {
    console.error("bench booth read failed", error.message);
    return fail(COULD_NOT[intent]);
  }
  return data ? { success: true, label: data.label } : fail(BOOTH_NOT_FOUND);
}

export async function insertBenchBooth(
  adminId: string,
  id: string,
  label: string,
): Promise<ActionResult> {
  const service = await createServiceClient();
  const { error } = await service.from("print_locations").insert({
    id,
    vendor_id: adminId,
    source_kit: BENCH_SOURCE_KIT,
    source_ref: crypto.randomUUID(),
    label,
    active: true,
  });
  if (error) {
    console.error("bench booth create failed", error.message);
    return fail("Could not create the booth. Try again.");
  }
  return { success: true };
}

export async function updateBenchBooth(
  adminId: string,
  id: string,
  label: string,
): Promise<ActionResult> {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("print_locations")
    .update({ label })
    .eq("id", id)
    .eq("vendor_id", adminId)
    .eq("source_kit", BENCH_SOURCE_KIT)
    .select("id");
  if (error) {
    console.error("bench booth rename failed", error.message);
    return fail(COULD_NOT.rename);
  }
  return data.length ? { success: true } : fail(BOOTH_NOT_FOUND);
}

export async function removeBenchBooth(
  adminId: string,
  id: string,
): Promise<ActionResult> {
  const service = await createServiceClient();
  // print_jobs.location_id does not cascade; everything else on the booth does.
  const jobs = await service
    .from("print_jobs")
    .delete()
    .eq("location_id", id)
    .eq("vendor_id", adminId);
  if (jobs.error) {
    console.error("bench booth job delete failed", jobs.error.message);
    return fail(COULD_NOT.delete);
  }

  const { data, error } = await service
    .from("print_locations")
    .delete()
    .eq("id", id)
    .eq("vendor_id", adminId)
    .eq("source_kit", BENCH_SOURCE_KIT)
    .select("id");
  if (error) {
    console.error("bench booth delete failed", error.message);
    return fail(
      "Deleted the test prints but not the booth. Try deleting it again.",
    );
  }
  return data.length ? { success: true } : fail(BOOTH_NOT_FOUND);
}
