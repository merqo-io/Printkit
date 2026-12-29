import { merqoBaseUrl } from "@merqo/ui/kit-api";
import { rateLimitStrict } from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT, TEST_PRINT_SOURCE_KIT } from "@/lib/test-print";
import type { ServiceClient } from "@/lib/ops-events";

const WINDOW_SECONDS = 15 * 60;
const GLOBAL_LIMIT = 10;
const GLOBAL_WINDOW_SECONDS = 10 * 60;
const MAX_JOBS = 100;
const TIMEOUT_MS = 3000;

// The reasons merqo's notify-founder route accepts; it rejects anything else.
const MERQO_REASONS = new Set([
  "expired",
  "printer_offline",
  "driver_error",
  "device_reported_error",
  "unrouted",
  "unknown",
]);

/**
 * Real failed jobs of this vendor in the alert window. `ops_events` also holds
 * test and bench failures, so it only supplies the candidate ids. At least 1,
 * since the alert is only sent for a failure that happened.
 */
async function countRecentFailures(
  supabase: ServiceClient,
  vendorId: string,
): Promise<number> {
  const since = new Date(Date.now() - WINDOW_SECONDS * 1000).toISOString();
  const { data: events, error: eventsError } = await supabase
    .from("ops_events")
    .select("ref")
    .eq("vendor_id", vendorId)
    .eq("kind", "print_failed")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(MAX_JOBS);
  if (eventsError || !events?.length) return 1;

  const { count, error } = await supabase
    .from("print_jobs")
    .select("id", { count: "exact", head: true })
    .in("id", [...new Set(events.map((event) => event.ref))])
    .eq("vendor_id", vendorId)
    .eq("status", "failed")
    // A plain `neq` would also drop the rows with no reason.
    .or("failure_reason.is.null,failure_reason.neq.cancelled")
    .neq("source_kit", TEST_PRINT_SOURCE_KIT)
    .neq("source_kit", BENCH_SOURCE_KIT);
  return error ? 1 : Math.max(1, count ?? 1);
}

/**
 * Tells the founder, through merqo, that a vendor's printing failed. Throttled
 * per vendor and overall, and fails closed: a limiter outage sends nothing
 * rather than one message per job. Only the vendor id, a count and a reason
 * leave PrintKit, never anything about the customer or order.
 */
export async function alertOperatorOfPrintFailure(
  vendorId: string,
  reason = "unknown",
): Promise<void> {
  const secret = process.env.MERQO_CUSTOMER_SECRET;
  if (!secret) {
    console.warn("print failure alert skipped: MERQO_CUSTOMER_SECRET unset");
    return;
  }

  const supabase = await createServiceClient();
  // The vendor bucket goes first, so one noisy vendor cannot use up the
  // global allowance.
  const allowed =
    (await rateLimitStrict(
      supabase,
      `opalert:print:${vendorId}`,
      1,
      WINDOW_SECONDS,
    )) &&
    (await rateLimitStrict(
      supabase,
      "opalert:print",
      GLOBAL_LIMIT,
      GLOBAL_WINDOW_SECONDS,
    ));
  if (!allowed) return;

  const res = await fetch(`${merqoBaseUrl()}/api/merqo/notify-founder`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      kind: "print_failure",
      kit_slug: "printkit",
      vendor_id: vendorId,
      count: await countRecentFailures(supabase, vendorId),
      reason: MERQO_REASONS.has(reason) ? reason : "unknown",
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) console.error("print failure alert rejected", res.status);
}
