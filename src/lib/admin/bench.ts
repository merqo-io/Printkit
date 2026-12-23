import { writeAudit } from "@/lib/admin/audit";
import { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

export const BENCH_LABEL_MAX = 128;

export type BenchBooth = { id: string; label: string; createdAt: string };

export type BenchListResult =
  { status: "ok"; booths: BenchBooth[] } | { status: "failed" };

export type BenchWriteResult = { ok: true } | { ok: false; error: string };

const NOT_FOUND = "Booth not found. Reload the page.";
const NOT_LOGGED = "Could not record this in the activity log. Try again.";

const fail = (error: string): BenchWriteResult => ({ ok: false, error });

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

export async function createBenchBooth(
  adminId: string,
  label: string,
): Promise<BenchWriteResult> {
  const id = crypto.randomUUID();
  const audited = await writeAudit({
    adminId,
    action: "bench_booth_created",
    targetId: id,
    detail: { label },
  });
  if (!audited) return fail(NOT_LOGGED);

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
  return { ok: true };
}

// Looked up before auditing, so a foreign or missing id leaves no audit row.
async function findBooth(adminId: string, id: string) {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("print_locations")
    .select("label")
    .eq("id", id)
    .eq("vendor_id", adminId)
    .eq("source_kit", BENCH_SOURCE_KIT)
    .maybeSingle();
  if (error) console.error("bench booth read failed", error.message);
  return { service, booth: data, error };
}

export async function renameBenchBooth(
  adminId: string,
  id: string,
  label: string,
): Promise<BenchWriteResult> {
  const failed = "Could not rename the booth. Try again.";
  const { service, booth, error: readError } = await findBooth(adminId, id);
  if (readError) return fail(failed);
  if (!booth) return fail(NOT_FOUND);

  const audited = await writeAudit({
    adminId,
    action: "bench_booth_renamed",
    targetId: id,
    detail: { from: booth.label, to: label },
  });
  if (!audited) return fail(NOT_LOGGED);

  const { data, error } = await service
    .from("print_locations")
    .update({ label })
    .eq("id", id)
    .eq("vendor_id", adminId)
    .eq("source_kit", BENCH_SOURCE_KIT)
    .select("id");
  if (error) {
    console.error("bench booth rename failed", error.message);
    return fail(failed);
  }
  return data.length ? { ok: true } : fail(NOT_FOUND);
}

export async function deleteBenchBooth(
  adminId: string,
  id: string,
): Promise<BenchWriteResult> {
  const failed = "Could not delete the booth. Try again.";
  const { service, booth, error: readError } = await findBooth(adminId, id);
  if (readError) return fail(failed);
  if (!booth) return fail(NOT_FOUND);

  const audited = await writeAudit({
    adminId,
    action: "bench_booth_deleted",
    targetId: id,
    detail: { label: booth.label },
  });
  if (!audited) return fail(NOT_LOGGED);

  // print_jobs.location_id does not cascade; everything else on the booth does.
  const jobs = await service
    .from("print_jobs")
    .delete()
    .eq("location_id", id)
    .eq("vendor_id", adminId);
  if (jobs.error) {
    console.error("bench booth job delete failed", jobs.error.message);
    return fail(failed);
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
  return data.length ? { ok: true } : fail(NOT_FOUND);
}
