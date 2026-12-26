import {
  DAY_MS,
  failedJobs,
  realJobs,
  stuckJobs,
  unroutedJobs,
} from "@/lib/admin/job-filters";
import { PRINTER_CATALOG } from "@/lib/printer-catalog";
import { printerState } from "@/lib/printers";
import { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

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
  return realJobs(
    service.from("print_jobs").select("id", { count: "exact", head: true }),
  );
}

async function countOf(
  query: PromiseLike<{ count: number | null; error: unknown }>,
): Promise<number> {
  const { count, error } = await query;
  if (error || count === null) throw error ?? new Error("no count returned");
  return count;
}

/** The printers that report their status, and which of them are offline now. */
export async function readTrackedPrinters(
  service: Service,
  now: Date,
  vendor?: string,
) {
  const page = async (from: number) => {
    let query = service
      .from("printers")
      // printers has two foreign keys to print_locations, so name one.
      .select(
        "id, vendor_id, display_name, last_seen_at, catalog_id, print_locations!printers_location_id_fkey!inner(source_kit, label)",
      )
      .neq("print_locations.source_kit", BENCH_SOURCE_KIT)
      .not("catalog_id", "in", `(${UNTRACKED_MODELS.join(",")})`);
    if (vendor) query = query.eq("vendor_id", vendor);
    const { data, error } = await query
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    return data;
  };

  const offline: Awaited<ReturnType<typeof page>> = [];
  let total = 0;
  for (let from = 0; ; from += PAGE_SIZE) {
    const data = await page(from);
    total += data.length;
    offline.push(
      ...data.filter(
        (p) => printerState(p.last_seen_at, now, p.catalog_id) === "offline",
      ),
    );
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

  const dayAgo = new Date(now.getTime() - DAY_MS).toISOString();

  const [failed, stuck, unrouted, received, printed, printers] =
    await Promise.all([
      safely("failed jobs", () => countOf(failedJobs(jobs(service), now))),
      safely("stuck jobs", () => countOf(stuckJobs(jobs(service), now))),
      safely("unrouted jobs", () => countOf(unroutedJobs(jobs(service)))),
      safely("received jobs", () =>
        countOf(jobs(service).gte("created_at", dayAgo)),
      ),
      safely("printed jobs", () =>
        countOf(
          jobs(service).eq("status", "printed").gte("printed_at", dayAgo),
        ),
      ),
      safely("printers", async () => {
        const { offline, total } = await readTrackedPrinters(service, now);
        return { offline: offline.length, total };
      }),
    ]);

  return { failed, stuck, unrouted, received, printed, printers };
}
