import type { Metadata } from "next";
import { getVendorSession } from "@/lib/vendor-session";
import {
  listPrintJobs,
  countUnroutedJobs,
  countFailedJobs,
  hasPrintedJob,
} from "@/lib/print-jobs-list";
import { countWaitingJobs } from "@/lib/waiting-jobs";
import { sweepVendorJobs } from "@/lib/job-dispatch";
import { hasStickerDesign } from "@/lib/sticker-design-status";
import { listLocationPrinterSummaries } from "@/lib/location-printer-summaries";
import { PageContainer, PageHeader } from "@merqo/ui";
import { LabelsPlanNotice } from "@/components/labels-plan-notice";
import { Panel } from "@/components/panel";
import { PrinterOfflineHint } from "@/components/printer-offline-hint";
import { PrinterStatusRow } from "@/components/printer-status-row";
import { TextLink } from "@/components/text-link";
import { JobHistoryTable } from "./history/job-history-table";
import { AutoRefresh } from "./auto-refresh";
import { DesignLabelCard } from "./design-label-card";
import { FailedJobsNotice } from "./failed-jobs-notice";
import { FirstRunPanel } from "./first-run-panel";
import { UnroutedJobsNotice } from "./unrouted-jobs-notice";
import { WaitingJobsNotice } from "./waiting-jobs-notice";

export const metadata: Metadata = {
  title: "Overview",
};

export default async function DashboardPage() {
  const { supabase, user } = await getVendorSession();
  // Settle timeouts before reading so an expired label never shows as queued.
  await sweepVendorJobs(user.id);
  const [
    recentJobs,
    printers,
    unroutedCount,
    failedCount,
    hasPrinted,
    hasDesign,
    planNotice,
  ] = await Promise.all([
    listPrintJobs(supabase, user.id, 5),
    listLocationPrinterSummaries(user.id),
    countUnroutedJobs(user.id),
    countFailedJobs(user.id),
    hasPrintedJob(user.id),
    hasStickerDesign(supabase, user.id),
    LabelsPlanNotice({ vendorId: user.id }),
  ]);

  const locations = printers.map(({ location }) => location);
  const waitingCount = await countWaitingJobs(
    supabase,
    user.id,
    printers
      .filter(({ state }) => state !== "online")
      .map(({ location }) => location.id),
  );
  const progress = {
    hasBooth: locations.length > 0,
    hasPrinter: printers.some(({ printer }) => printer !== null),
    hasPrintedJob: hasPrinted,
  };
  // The designer needs a booth named when there are several.
  const designBooth = printers.find(({ printer }) => printer !== null);
  const qkitUrl = process.env.NEXT_PUBLIC_QKIT_URL;

  return (
    <PageContainer>
      <AutoRefresh />
      <PageHeader
        responsive
        eyebrow={locations.length > 0 ? "Your booths" : undefined}
        title="Overview"
        description="Whether each booth's printer is online, and the latest labels from QKit orders."
      />

      <div className="space-y-8">
        {planNotice}
        <UnroutedJobsNotice count={unroutedCount} />
        <FailedJobsNotice count={failedCount} />
        <WaitingJobsNotice count={waitingCount} />

        <FirstRunPanel
          progress={progress}
          qkitUrl={qkitUrl}
          email={user.email}
        />

        {designBooth && !hasDesign && (
          <DesignLabelCard locationId={designBooth.location.id} />
        )}

        {locations.length > 0 && (
          <section aria-labelledby="booths-heading">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="booths-heading" className="text-base font-semibold">
                Booths
              </h2>
              <TextLink
                href="/dashboard/printers"
                className="inline-flex min-h-11 items-center text-sm"
              >
                Manage printers
              </TextLink>
            </div>
            <Panel className="mt-3 divide-y p-0">
              {printers.map(({ location: loc, printer, state }) => (
                <div key={loc.id} className="space-y-2 px-5 py-4">
                  <PrinterStatusRow
                    label={loc.label}
                    printerName={printer?.display_name ?? null}
                    state={state}
                    lastSeenAt={printer?.last_seen_at ?? null}
                  />
                  {state === "offline" && printer && (
                    <PrinterOfflineHint
                      printer={printer}
                      href="/dashboard/printers"
                      linkLabel="Go to Printers"
                    />
                  )}
                </div>
              ))}
            </Panel>
          </section>
        )}

        <section aria-labelledby="recent-heading">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="recent-heading" className="text-base font-semibold">
              Recent jobs
            </h2>
            <TextLink
              href="/dashboard/history"
              className="inline-flex min-h-11 items-center text-sm"
            >
              View all
            </TextLink>
          </div>
          <div className="mt-3">
            <JobHistoryTable jobs={recentJobs} locations={locations} />
          </div>
        </section>
      </div>
    </PageContainer>
  );
}
