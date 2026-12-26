import type { Metadata } from "next";
import Link from "next/link";
import { getVendorSession } from "@/lib/vendor-session";
import { isHistoryCursor, listPrintHistoryPage } from "@/lib/print-history";
import { listActiveLocations } from "@/lib/print-locations";
import { sweepVendorJobs } from "@/lib/job-dispatch";
import { PageContainer, PageHeader } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { AutoRefresh } from "../auto-refresh";
import { HistoryFilter } from "./history-filter";
import { JobHistoryTable } from "./job-history-table";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

export const metadata: Metadata = {
  title: "History",
};

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ unrouted?: string; cursor?: string }>;
}) {
  const [{ supabase, user }, params] = await Promise.all([
    getVendorSession(),
    searchParams,
  ]);
  const unrouted = params.unrouted === "1";
  const cursor =
    params.cursor && isHistoryCursor(params.cursor) ? params.cursor : undefined;
  // Settle timeouts before reading so the list shows current statuses.
  await sweepVendorJobs(user.id);
  const [{ jobs, nextCursor }, locations, queued] = await Promise.all([
    listPrintHistoryPage(supabase, user.id, {
      unrouted,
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
  const next = new URLSearchParams();
  if (unrouted) next.set("unrouted", "1");
  if (nextCursor) next.set("cursor", nextCursor);

  let emptyMessage: string | undefined;
  if (unrouted) emptyMessage = "Every label has a booth.";
  else if (cursor) emptyMessage = "No older labels.";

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
      <HistoryFilter unrouted={unrouted} />

      <JobHistoryTable
        jobs={jobs}
        locations={locations}
        emptyMessage={emptyMessage}
        queuedCount={queued.count ?? 0}
      />
      {(cursor || nextCursor) && (
        <nav
          aria-label="Label history pages"
          className="mt-6 flex flex-wrap gap-3"
        >
          {cursor && (
            <Button asChild variant="outline" size="sm">
              <Link
                href={
                  unrouted
                    ? "/dashboard/history?unrouted=1"
                    : "/dashboard/history"
                }
              >
                Newest labels
              </Link>
            </Button>
          )}
          {nextCursor && (
            <Button asChild variant="outline" size="sm">
              <Link href={"/dashboard/history?" + next.toString()}>
                Older labels
              </Link>
            </Button>
          )}
        </nav>
      )}
    </PageContainer>
  );
}
