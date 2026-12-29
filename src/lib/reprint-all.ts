// Server-only: reads through the caller's session client, so RLS scopes it.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import { failedLabels } from "@/lib/failed-labels";
import { recentlyQueuedFilter } from "@/lib/print-jobs-list";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

/** The most labels one press puts back in the queue. */
export const REPRINT_ALL_LIMIT = 100;

const PAGE_SIZE = 1000;
// Both can mean the printer got the label before the failure was recorded.
const MAY_HAVE_PRINTED = ["device_reported_error", "driver_error"];

export type ReprintSelection = {
  /** Oldest first, at most REPRINT_ALL_LIMIT. */
  ids: string[];
  /** Eligible labels left for another press. */
  remaining: number;
  /** Failed labels left out because requeueing them would only fail again. */
  needBooth: number;
  mayHavePrinted: boolean;
  /** The booths the selected labels go to. */
  locationIds: string[];
};

type FailedRow = {
  id: string;
  created_at: string;
  location_id: string | null;
  failure_reason: string | null;
};

/**
 * Every failed label of the window, oldest first. Paged until an empty page,
 * because the server caps the rows of one response and a short count would be
 * silent. Null when a read failed.
 */
async function readFailed(
  supabase: SupabaseClient<Database, "printkit">,
  vendorId: string,
): Promise<FailedRow[] | null> {
  const recent = recentlyQueuedFilter();
  const rows: FailedRow[] = [];
  let after: FailedRow | undefined;
  for (;;) {
    let query = failedLabels(
      supabase
        .from("print_jobs")
        .select("id, created_at, location_id, failure_reason")
        .eq("vendor_id", vendorId),
    )
      .or(recent)
      // The retention purge empties the payload; such a label would print blank.
      .neq("payload", "{}");
    if (after)
      query = query.or(
        `created_at.gt.${after.created_at},and(created_at.eq.${after.created_at},id.gt.${after.id})`,
      );
    const { data, error } = await query
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (error || !data) {
      console.error("selectReprintable failed", error?.message ?? "no rows");
      return null;
    }
    if (data.length === 0) return rows;
    const last: FailedRow = data[data.length - 1];
    if (last.id === after?.id) {
      console.error("selectReprintable cursor did not advance");
      return null;
    }
    rows.push(...data);
    after = last;
  }
}

/**
 * What "Reprint all failed" would requeue. The History page and the action both
 * use it, so the dialog and the result agree. Null when a read failed.
 */
export async function selectReprintable(
  supabase: SupabaseClient<Database, "printkit">,
  vendorId: string,
): Promise<ReprintSelection | null> {
  const [failed, booths] = await Promise.all([
    readFailed(supabase, vendorId),
    supabase
      .from("print_locations")
      .select("id")
      .eq("vendor_id", vendorId)
      .eq("active", true)
      .neq("source_kit", BENCH_SOURCE_KIT),
  ]);
  if (booths.error || !booths.data) {
    console.error(
      "selectReprintable booth read failed",
      booths.error?.message ?? "no rows",
    );
    return null;
  }
  if (!failed) return null;

  const active = new Set(booths.data.map((booth) => booth.id));
  const eligible = failed.filter(
    (row) => row.location_id !== null && active.has(row.location_id),
  );
  const selected = eligible.slice(0, REPRINT_ALL_LIMIT);
  return {
    ids: selected.map((row) => row.id),
    remaining: eligible.length - selected.length,
    needBooth: failed.length - eligible.length,
    mayHavePrinted: selected.some((row) =>
      MAY_HAVE_PRINTED.includes(row.failure_reason ?? ""),
    ),
    locationIds: [...new Set(selected.map((row) => row.location_id!))],
  };
}
