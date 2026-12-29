import type { Metadata } from "next";
import Link from "next/link";
import { getVendorSession } from "@/lib/vendor-session";
import { isHistoryCursor, listPrintHistoryPage } from "@/lib/print-history";
import { listActiveLocations } from "@/lib/print-locations";
import { sweepVendorJobs } from "@/lib/job-dispatch";
import { PageContainer, PageHeader } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { AutoRefresh } from "../auto-refresh";
import { HistoryFilter, type LabelFilter } from "./history-filter";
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

/** A pager link, which keeps the active filter. */
function historyHref(filter: LabelFilter, cursor?: string | null): string {
  const query = new URLSearchParams(FILTER_QUERY[filter]);
  if (cursor) query.set("cursor", cursor);
  const search = query.toString();
  return search ? "/dashboard/history?" + search : "/dashboard/history";
}

function emptyMessageFor(
  filter: LabelFilter,
  cursor?: string,
): string | undefined {
  if (filter === "unrouted") return "Every label has a booth.";
  if (cursor) return "No older labels.";
  if (filter === "failed") return "No failed labels.";
  return undefined;
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    unrouted?: string;
    status?: string;
    cursor?: string;
  }>;
}) {
  const [{ supabase, user }, params] = await Promise.all([
    getVendorSession(),
    searchParams,
  ]);
  const filter = readFilter(params);
  const cursor =
    params.cursor && isHistoryCursor(params.cursor) ? params.cursor : undefined;
  // Settle timeouts before reading so the list shows current statuses.
  await sweepVendorJobs(user.id);
  const [{ jobs, nextCursor }, locations, queued] = await Promise.all([
    listPrintHistoryPage(supabase, user.id, {
      unrouted: filter === "unrouted",
      failed: filter === "failed",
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
  const offer =
    filter === "failed" && !cursor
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
      <HistoryFilter filter={filter} />
      {offer && (
        <ReprintAllButton
          count={offer.ids.length}
          remaining={offer.remaining}
          needBooth={offer.needBooth}
          mayHavePrinted={offer.mayHavePrinted}
          offlineBooths={offer.offlineBooths}
        />
      )}

      <JobHistoryTable
        jobs={jobs}
        locations={locations}
        emptyMessage={emptyMessageFor(filter, cursor)}
        queuedCount={queued.count ?? 0}
      />
      {(cursor || nextCursor) && (
        <nav
          aria-label="Label history pages"
          className="mt-6 flex flex-wrap gap-3"
        >
          {cursor && (
            <Button asChild variant="outline" size="sm">
              <Link href={historyHref(filter)}>Newest labels</Link>
            </Button>
          )}
          {nextCursor && (
            <Button asChild variant="outline" size="sm">
              <Link href={historyHref(filter, nextCursor)}>Older labels</Link>
            </Button>
          )}
        </nav>
      )}
    </PageContainer>
  );
}
