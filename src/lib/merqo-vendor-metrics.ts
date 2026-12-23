export type VendorMetricCounts = {
  printerCount: number;
  hasJobs: boolean;
  printed7d: number;
  failed7d: number;
};

export type VendorMetric = {
  key: string;
  label: string;
  value: string;
  hint?: string;
};

export type VendorMetricsPayload = {
  product: "printkit";
  generated_at: string;
  metrics: VendorMetric[];
};

const DAY_MS = 86_400_000;
const sgDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Singapore",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Singapore midnight opening the 7-day window that ends today, as an ISO string. */
export function sevenDayWindowStart(nowMs: number): string {
  const todayStart = Date.parse(`${sgDay.format(nowMs)}T00:00:00+08:00`);
  return new Date(todayStart - 6 * DAY_MS).toISOString();
}

/**
 * The vendor's own figures for the merqo hub tile. Every vendor gets all of
 * them: PrintKit hides no count or history by plan. An empty list tells the
 * hub to hide the tile.
 */
export function computeVendorMetrics(
  counts: VendorMetricCounts,
  nowMs: number,
): VendorMetricsPayload {
  const unused = counts.printerCount === 0 && !counts.hasJobs;
  return {
    product: "printkit",
    generated_at: new Date(nowMs).toISOString(),
    metrics: unused
      ? []
      : [
          {
            key: "labels_printed_7d",
            label: "Labels printed (7d)",
            value: String(counts.printed7d),
            hint: "Today and the 6 days before, Singapore time",
          },
          {
            key: "failed_jobs_7d",
            label: "Failed print jobs (7d)",
            value: String(counts.failed7d),
          },
          {
            key: "printers",
            label: "Printers set up",
            value: String(counts.printerCount),
          },
        ],
  };
}
