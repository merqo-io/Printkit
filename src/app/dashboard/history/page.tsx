import type { Metadata } from "next";
import Link from "next/link";
import { getVendorSession } from "@/lib/vendor-session";
import {
  isHistoryCursor,
  listPrintHistoryPage,
  parseHistorySearch,
} from "@/lib/print-history";
import { listActiveLocations } from "@/lib/print-locations";
import { sweepVendorJobs } from "@/lib/job-dispatch";
import { EmptyState, PageContainer, PageHeader } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { AutoRefresh } from "../auto-refresh";
import { HistoryFilter, type LabelFilter } from "./history-filter";
import { HistorySearch } from "./history-search";
import { JobHistoryTable } from "./job-history-table";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";
import { selectReprintable } from "@/lib/reprint-all";
import { listLocationPrinterSummaries } from "@/lib/location-printer-summaries";
import { ReprintAllButton } from "./reprint-all-button";

export const metadata: Metadata = {
  title: "History",
};

const FILTER_QUERY: Record<LabelFilter, Record<string, string>> = {
  all: {},
  failed: { status: "failed" },
  unrouted: { unrouted: "1" },
};

function readFilter(params: {
  unrouted?: string;
  status?: string;
}): LabelFilter {
  if (params.unrouted === "1") return "unrouted";
  return params.status === "failed" ? "failed" : "all";
}

/** What "Reprint all failed" would do, or null when there is nothing to offer. */
async function reprintOffer(
  supabase: Parameters<typeof selectReprintable>[0],
  vendorId: string,
) {
  const selection = await selectReprintable(supabase, vendorId);
  if (!selection || selection.ids.length === 0) return null;
  const targets = new Set(selection.locationIds);
  const offlineBooths = (await listLocationPrinterSummaries(vendorId))
    .filter(
      ({ location, state }) => targets.has(location.id) && state !== "online",
    )
    .map(({ location }) => location.label);
  return { ...selection, offlineBooths };
}

/** A History link, which keeps the active filter and search. */
function historyHref(
  filter: LabelFilter,
  search: string,
  cursor?: string | null,
): string {
  const query = new URLSearchParams(FILTER_QUERY[filter]);
  if (search) query.set("q", search);
  if (cursor) query.set("cursor", cursor);
  const suffix = query.toString();
  return suffix ? "/dashboard/history?" + suffix : "/dashboard/history";
}

function emptyMessageFor(
  filter: LabelFilter,
  search: string,
  cursor?: string,
): string | undefined {
  if (search && !cursor)
    return `No label matches "${search}". Labels older than 90 days can't be searched by name or order number, because those details are deleted.`;
  if (cursor) return "No older labels.";
  if (filter === "unrouted") return "Every label has a booth.";
  if (filter === "failed") return "No failed labels.";
  return undefined;
}

function HistoryPager({
  filter,
  search,
  cursor,
  nextCursor,
}: {
  filter: LabelFilter;
  search: string;
  cursor?: string;
  nextCursor: string | null;
}) {
  if (!cursor && !nextCursor) return null;
  return (
    <nav aria-label="Label history pages" className="mt-6 flex flex-wrap gap-3">
      {cursor && (
        <Button asChild variant="outline" size="sm">
          <Link href={historyHref(filter, search)}>Newest labels</Link>
        </Button>
      )}
      {nextCursor && (
        <Button asChild variant="outline" size="sm">
          <Link href={historyHref(filter, search, nextCursor)}>
            Older labels
          </Link>
        </Button>
      )}
    </nav>
  );
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    unrouted?: string;
    status?: string;
    cursor?: string;
    q?: string | string[];
  }>;
}) {
  const [{ supabase, user }, params] = await Promise.all([
    getVendorSession(),
    searchParams,
  ]);
  const filter = readFilter(params);
  const search = parseHistorySearch(params.q)?.text ?? "";
  const cursor =
    params.cursor && isHistoryCursor(params.cursor) ? params.cursor : undefined;
  // Settle timeouts before reading so the list shows current statuses.
  await sweepVendorJobs(user.id);
  const [{ jobs, nextCursor }, locations, queued] = await Promise.all([
    listPrintHistoryPage(supabase, user.id, {
      unrouted: filter === "unrouted",
      failed: filter === "failed",
      search,
      cursor,
    }),
    listActiveLocations(user.id),
    supabase
      .from("print_jobs")
      .select("id", { count: "exact", head: true })
      .eq("vendor_id", user.id)
      .eq("status", "queued")
      .neq("source_kit", BENCH_SOURCE_KIT),
  ]);
  // "Reprint all failed" ignores the search, so it is not offered beside results.
  const offer =
    filter === "failed" && !cursor && !search
      ? await reprintOffer(supabase, user.id)
      : null;
  // A label still on its way can change status within seconds.
  const inFlight = jobs.some(
    (job) => job.status === "queued" || job.status === "sent",
  );

  return (
    <PageContainer>
      {/* Older pages stay still so rows do not move under the reader. */}
      {!cursor && <AutoRefresh intervalMs={inFlight ? 15_000 : 60_000} />}
      <PageHeader
        responsive
        eyebrow="Label history"
        title="History"
        description="Every label, newest first."
      />
      <HistorySearch
        search={search}
        filterQuery={FILTER_QUERY[filter]}
        clearHref={historyHref(filter, "")}
      />
      <HistoryFilter filter={filter} search={search} />
      {offer && (
        <ReprintAllButton
          count={offer.ids.length}
          remaining={offer.remaining}
          needBooth={offer.needBooth}
          mayHavePrinted={offer.mayHavePrinted}
          offlineBooths={offer.offlineBooths}
        />
      )}

      {search && jobs.length === 0 ? (
        <EmptyState
          title="No matching labels."
          description={emptyMessageFor(filter, search, cursor)}
        />
      ) : (
        <JobHistoryTable
          jobs={jobs}
          locations={locations}
          emptyMessage={emptyMessageFor(filter, search, cursor)}
          // "Cancel all queued" cancels every queued label, not just the matches.
          queuedCount={search ? 0 : (queued.count ?? 0)}
        />
      )}
      <HistoryPager
        filter={filter}
        search={search}
        cursor={cursor}
        nextCursor={nextCursor}
      />
    </PageContainer>
  );
}
