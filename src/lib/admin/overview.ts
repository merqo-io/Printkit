import {
  JOB_EXPIRY_MS,
  VENDOR_CLOUD_CONFIRM_TIMEOUT_MS,
} from "@/lib/job-expiry";
import { PRINTER_CATALOG } from "@/lib/printer-catalog";
import { printerState } from "@/lib/printers";
import { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT, TEST_PRINT_SOURCE_KIT } from "@/lib/test-print";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 1000;

// Vendor-cloud printers never write last_seen_at, so they would always read as
// offline. The virtual printer is a testing tab, offline whenever it is closed.
const UNTRACKED_MODELS = PRINTER_CATALOG.filter(
  (m) => m.connector === "vendor_cloud" || m.id === "virtual",
).map((m) => m.id);

// null means the read failed, which must never be shown as zero.
export type Overview = {
  failed: number | null;
  stuck: number | null;
  unrouted: number | null;
  received: number | null;
  printed: number | null;
  printers: { offline: number; total: number } | null;
};

type Service = Awaited<ReturnType<typeof createServiceClient>>;

async function safely<T>(label: string, read: () => Promise<T>) {
  try {
    return await read();
  } catch (err) {
    console.error(`admin overview: ${label} failed`, err);
    return null;
  }
}

function jobs(service: Service) {
  return service
    .from("print_jobs")
    .select("id", { count: "exact", head: true })
    .neq("source_kit", TEST_PRINT_SOURCE_KIT)
    .neq("source_kit", BENCH_SOURCE_KIT);
}

async function countOf(
  query: PromiseLike<{ count: number | null; error: unknown }>,
): Promise<number> {
  const { count, error } = await query;
  if (error || count === null) throw error ?? new Error("no count returned");
  return count;
}

async function readPrinters(service: Service, now: Date) {
  let offline = 0;
  let total = 0;
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await service
      .from("printers")
      // printers has two foreign keys to print_locations, so name one.
      .select(
        "id, last_seen_at, catalog_id, print_locations!printers_location_id_fkey!inner(source_kit)",
      )
      .neq("print_locations.source_kit", BENCH_SOURCE_KIT)
      .not("catalog_id", "in", `(${UNTRACKED_MODELS.join(",")})`)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    total += data.length;
    offline += data.filter(
      (p) => printerState(p.last_seen_at, now, p.catalog_id) === "offline",
    ).length;
    if (data.length < PAGE_SIZE) return { offline, total };
  }
}

export async function getOverview(now: Date = new Date()): Promise<Overview> {
  const service = await safely("client", createServiceClient);
  if (!service) {
    return {
      failed: null,
      stuck: null,
      unrouted: null,
      received: null,
      printed: null,
      printers: null,
    };
  }

  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const dayAgo = ago(DAY_MS);
  const sentBefore = ago(VENDOR_CLOUD_CONFIRM_TIMEOUT_MS);
  const queuedBefore = ago(JOB_EXPIRY_MS);

  const [failed, stuck, unrouted, received, printed, printers] =
    await Promise.all([
      safely("failed jobs", () =>
        countOf(
          jobs(service)
            .eq("status", "failed")
            // A cancelled job is someone's choice, not a fault.
            .or("failure_reason.is.null,failure_reason.neq.cancelled")
            .gte("created_at", dayAgo),
        ),
      ),
      safely("stuck jobs", () =>
        countOf(
          jobs(service).or(
            [
              `and(status.eq.sent,sent_at.lt.${sentBefore})`,
              `and(status.eq.queued,location_id.not.is.null,requeued_at.is.null,created_at.lt.${queuedBefore})`,
              `and(status.eq.queued,location_id.not.is.null,requeued_at.lt.${queuedBefore})`,
            ].join(","),
          ),
        ),
      ),
      safely("unrouted jobs", () =>
        countOf(jobs(service).eq("status", "queued").is("location_id", null)),
      ),
      safely("received jobs", () =>
        countOf(jobs(service).gte("created_at", dayAgo)),
      ),
      safely("printed jobs", () =>
        countOf(
          jobs(service).eq("status", "printed").gte("printed_at", dayAgo),
        ),
      ),
      safely("printers", () => readPrinters(service, now)),
    ]);

  return { failed, stuck, unrouted, received, printed, printers };
}
