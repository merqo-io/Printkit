// Who counts as a PrintKit vendor. Sign-in is shared by every Merqo kit, so an
// account alone does not: it needs a booth of its own, a job that needs
// attention, or label access.
import {
  failedJobs,
  realJobs,
  stuckJobs,
  unroutedJobs,
} from "@/lib/admin/job-filters";
import { KEYSET_PAGE, readAll } from "@/lib/admin/read-all";
import type { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";
import type { Database } from "@/lib/types";

type Service = Awaited<ReturnType<typeof createServiceClient>>;
type Tables = Database["printkit"]["Tables"];

export type Entitlement = Pick<
  Tables["vendor_entitlements"]["Row"],
  "tier" | "valid_until" | "event_pass_starts_at" | "event_pass_ends_at"
>;
export const ENTITLEMENT_COLUMNS =
  "vendor_id, tier, valid_until, event_pass_starts_at, event_pass_ends_at";

export type Plan =
  { kind: "paid" } | { kind: "pass"; endsAt: string } | { kind: "free" };

/**
 * The vendor's plan now. Anything but "free" is label access, by the same rule
 * as `printkit.vendor_has_label_access` (migration 0017): the two must agree.
 */
export function planOf(row: Entitlement | null | undefined, now: Date): Plan {
  if (!row) return { kind: "free" };
  const at = now.getTime();
  const { valid_until, event_pass_starts_at, event_pass_ends_at } = row;
  if (
    row.tier === "paid" &&
    (valid_until === null || Date.parse(valid_until) > at)
  ) {
    return { kind: "paid" };
  }
  if (
    event_pass_starts_at !== null &&
    event_pass_ends_at !== null &&
    Date.parse(event_pass_starts_at) <= at &&
    at < Date.parse(event_pass_ends_at)
  ) {
    return { kind: "pass", endsAt: event_pass_ends_at };
  }
  return { kind: "free" };
}

export type Attention = { failed: number; stuck: number; unrouted: number };

export const needsAttention = ({ failed, stuck, unrouted }: Attention) =>
  failed + stuck + unrouted > 0;

async function countOf(
  query: PromiseLike<{ count: number | null; error: unknown }>,
): Promise<number> {
  const { count, error } = await query;
  if (error || count === null) throw error ?? new Error("no count returned");
  return count;
}

/**
 * What makes `id` a vendor, or null when nothing does. `id` must already be a
 * checked UUID. Throws when a read fails.
 */
export async function readVendorRecord(
  service: Service,
  id: string,
  now: Date,
) {
  const jobs = () =>
    realJobs(
      service.from("print_jobs").select("id", { count: "exact", head: true }),
    ).eq("vendor_id", id);
  const [booths, failed, stuck, unrouted, entitlement] = await Promise.all([
    readAll("id", (after) =>
      service
        .from("print_locations")
        .select("id, label, source_kit, active, created_at")
        .eq("vendor_id", id)
        .neq("source_kit", BENCH_SOURCE_KIT)
        .gt("id", after)
        .order("id")
        .limit(KEYSET_PAGE),
    ),
    countOf(failedJobs(jobs(), now)),
    countOf(stuckJobs(jobs(), now)),
    countOf(unroutedJobs(jobs())),
    service
      .from("vendor_entitlements")
      .select(ENTITLEMENT_COLUMNS)
      .eq("vendor_id", id)
      .maybeSingle(),
  ]);
  if (entitlement.error) throw new Error(entitlement.error.message);

  const attention = { failed, stuck, unrouted };
  const plan = planOf(entitlement.data, now);
  if (!booths.length && !needsAttention(attention) && plan.kind === "free") {
    return null;
  }
  return { booths, attention, plan };
}

/** The account's email, or null when it has none. Throws when unreadable. */
export async function readVendorEmail(service: Service, id: string) {
  const { data, error } = await service.auth.admin.getUserById(id);
  if (error) throw new Error(error.message);
  return data.user?.email ?? null;
}
