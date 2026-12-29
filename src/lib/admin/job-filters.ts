import {
  JOB_EXPIRY_MS,
  VENDOR_CLOUD_CONFIRM_TIMEOUT_MS,
} from "@/lib/job-expiry";
import { BENCH_SOURCE_KIT, TEST_PRINT_SOURCE_KIT } from "@/lib/test-print";

export const DAY_MS = 24 * 60 * 60 * 1000;

// The few filter methods used here. The callers' builders differ in their row
// types, so each function hands back the type it was given.
type Filters = {
  eq(column: string, value: string): Filters;
  neq(column: string, value: string): Filters;
  is(column: string, value: null): Filters;
  gte(column: string, value: string): Filters;
  or(filters: string): Filters;
};
const filters = (query: unknown) => query as Filters;

const before = (now: Date, ms: number) =>
  new Date(now.getTime() - ms).toISOString();

/** Leaves out test prints and bench jobs. */
export function realJobs<Q>(query: Q): Q {
  return filters(query)
    .neq("source_kit", TEST_PRINT_SOURCE_KIT)
    .neq("source_kit", BENCH_SOURCE_KIT) as Q;
}

export function failedJobs<Q>(query: Q, now: Date): Q {
  return (
    filters(query)
      .eq("status", "failed")
      // A cancelled job is someone's choice, not a fault.
      .or("failure_reason.is.null,failure_reason.neq.cancelled")
      .gte("created_at", before(now, DAY_MS)) as Q
  );
}

export function stuckJobs<Q>(query: Q, now: Date): Q {
  const sentBefore = before(now, VENDOR_CLOUD_CONFIRM_TIMEOUT_MS);
  const queuedBefore = before(now, JOB_EXPIRY_MS);
  return filters(query).or(
    [
      `and(status.eq.sent,sent_at.lt.${sentBefore})`,
      `and(status.eq.queued,location_id.not.is.null,requeued_at.is.null,created_at.lt.${queuedBefore})`,
      `and(status.eq.queued,location_id.not.is.null,requeued_at.lt.${queuedBefore})`,
    ].join(","),
  ) as Q;
}

export function unroutedJobs<Q>(query: Q): Q {
  return filters(query).eq("status", "queued").is("location_id", null) as Q;
}
