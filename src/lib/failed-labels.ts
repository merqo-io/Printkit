import { BENCH_SOURCE_KIT, TEST_PRINT_SOURCE_KIT } from "@/lib/test-print";

// The few filter methods used here. The callers' builders differ in their row
// types, so the function hands back the type it was given.
type Filters = {
  eq(column: string, value: string): Filters;
  neq(column: string, value: string): Filters;
  or(filters: string): Filters;
};

/**
 * The vendor's labels that did not print, shared by the Overview count and the
 * History filter so the two cannot disagree on what "failed" means.
 */
export function failedLabels<Q>(query: Q): Q {
  return (
    (query as unknown as Filters)
      .eq("status", "failed")
      // A cancelled job is someone's choice, not a fault. A plain `neq` would
      // also drop the rows with no reason.
      .or("failure_reason.is.null,failure_reason.neq.cancelled")
      .neq("source_kit", TEST_PRINT_SOURCE_KIT)
      .neq("source_kit", BENCH_SOURCE_KIT) as Q
  );
}
