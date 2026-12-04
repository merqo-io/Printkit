import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";

/**
 * Queued labels routed to booths whose printer is not connected. Uses the
 * vendor's own session client so RLS scopes the read; the explicit vendor
 * filter only backs it up. Unrouted jobs are excluded: they have their own
 * notice and cannot print until a booth is chosen.
 */
export async function countWaitingJobs(
  supabase: SupabaseClient<Database, "printkit">,
  vendorId: string,
  offlineLocationIds: string[],
): Promise<number> {
  if (offlineLocationIds.length === 0) return 0;
  const { count, error } = await supabase
    .from("print_jobs")
    .select("id", { count: "exact", head: true })
    .eq("vendor_id", vendorId)
    .eq("status", "queued")
    .in("location_id", offlineLocationIds);

  if (error) {
    console.error("countWaitingJobs failed", error.message);
    return 0;
  }
  return count ?? 0;
}
