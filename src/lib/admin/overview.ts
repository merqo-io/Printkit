import {
  DAY_MS,
  failedJobs,
  realJobs,
  stuckJobs,
  unroutedJobs,
} from "@/lib/admin/job-filters";
import type { People } from "@/lib/admin/activity";
import type { Plan } from "@/lib/admin/vendor-rule";
import type { VendorStatus } from "@/lib/admin/vendor-status";
import {
  readBooths,
  readJobOwners,
  readPlans,
  readPrinters,
  tallyVendors,
  vendorIdsOf,
  type VendorSources,
} from "@/lib/admin/vendors";
import { listAllUsers } from "@/lib/list-all-users";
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

const NAMED_VENDORS = 3;

/** The vendors behind one kind of problem. `names` is null when unreadable. */
export type AffectedVendors = { count: number; names: string[] | null };

/** Vendors whose status is stuck, which is not about their jobs. */
export type StuckVendors = {
  count: number;
  named: { name: string; reason: string }[] | null;
};

// Healthy, quiet and new rest on two weeks of jobs, which this page leaves
// unread, so only the statuses that do not are counted.
export type CountedStatus = Extract<VendorStatus, "attention" | "stuck">;

export type VendorTotals = {
  total: number;
  plans: Record<Plan["kind"], number>;
  statuses: Record<CountedStatus, number>;
};

// null means the read failed, which must never be shown as zero.
export type Overview = {
  failed: number | null;
  stuck: number | null;
  unrouted: number | null;
  received: number | null;
  printed: number | null;
  printers: { offline: number; total: number } | null;
  vendors: VendorTotals | null;
  stuckVendors: StuckVendors | null;
  shops: Record<LabelProblem, AffectedVendors | null>;
  people: People;
};

type LabelProblem = "failed" | "stuck" | "unrouted";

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

// Most jobs first, so the names shown are the worst hit.
function affected(
  jobs: { vendor_id: string }[] | null,
  emails: Map<string, string> | null,
): AffectedVendors | null {
  if (!jobs) return null;
  const counts = new Map<string, number>();
  for (const { vendor_id } of jobs) {
    counts.set(vendor_id, (counts.get(vendor_id) ?? 0) + 1);
  }
  if (counts.size === 0) return { count: 0, names: [] };
  if (!emails) return { count: counts.size, names: null };
  const names = [...counts]
    .map(([id, jobCount]) => ({ name: emails.get(id) || id, jobCount }))
    .sort((a, b) => b.jobCount - a.jobCount || a.name.localeCompare(b.name))
    .slice(0, NAMED_VENDORS)
    .map((vendor) => vendor.name);
  return { count: counts.size, names };
}

function totalsOf(vendors: ReturnType<typeof tallyVendors>): VendorTotals {
  const totals: VendorTotals = {
    total: vendors.length,
    plans: { paid: 0, pass: 0, free: 0 },
    statuses: { attention: 0, stuck: 0 },
  };
  for (const vendor of vendors) {
    totals.plans[vendor.plan.kind] += 1;
    if (vendor.status === "attention" || vendor.status === "stuck") {
      totals.statuses[vendor.status] += 1;
    }
  }
  return totals;
}

// The same rule as `readTrackedPrinters`, over the read the totals also use.
function printerFigures(printers: VendorSources["printers"], now: Date) {
  const tracked = printers.filter(
    (p) => !UNTRACKED_MODELS.includes(p.catalog_id),
  );
  const offline = tracked.filter(
    (p) => printerState(p.last_seen_at, now, p.catalog_id) === "offline",
  );
  return { offline: offline.length, total: tracked.length };
}

type CountedSources = Omit<VendorSources, "recent">;
type Read<T> = { [K in keyof T]: T[K] | null };

function stuckAmong(
  vendors: ReturnType<typeof tallyVendors>,
  emails: Map<string, string> | null,
): StuckVendors {
  const stuck = vendors.flatMap(({ id, status, reason }) =>
    status === "stuck" && reason ? [{ id, reason }] : [],
  );
  if (stuck.length === 0) return { count: 0, named: [] };
  if (!emails) return { count: stuck.length, named: null };
  const named = stuck
    .map(({ id, reason }) => ({ name: emails.get(id) || id, reason }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, NAMED_VENDORS);
  return { count: stuck.length, named };
}

// A status rests on all of these, so one failed read leaves every vendor unread.
function tallyRead(sources: Read<CountedSources>, now: Date) {
  if (Object.values(sources).some((rows) => rows === null)) return null;
  const read = sources as CountedSources;
  return tallyVendors({ ...read, recent: [] }, now);
}

// Any one read proves who it names a vendor, so a failed one only drops links.
function knownVendors(
  { booths, failed, stuck, unrouted, plans }: Read<CountedSources>,
  now: Date,
) {
  return vendorIdsOf(
    {
      booths: booths ?? [],
      failed: failed ?? [],
      stuck: stuck ?? [],
      unrouted: unrouted ?? [],
      plans: plans ?? [],
    },
    now,
  );
}

async function readEmails(service: Service) {
  const users = await listAllUsers(service);
  if (!users.data) throw new Error(users.error?.message ?? "no users returned");
  return new Map(
    users.data.users.flatMap((u) =>
      u.email ? [[u.id, u.email] as const] : [],
    ),
  );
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
      vendors: null,
      stuckVendors: null,
      shops: { failed: null, stuck: null, unrouted: null },
      people: { emails: null, vendorIds: new Set() },
    };
  }

  const dayAgo = new Date(now.getTime() - DAY_MS).toISOString();
  const owners = (label: string, narrow: Parameters<typeof readJobOwners>[1]) =>
    safely(label, () => readJobOwners(service, narrow));

  const [
    booths,
    printers,
    failed,
    stuck,
    unrouted,
    plans,
    emails,
    received,
    printed,
  ] = await Promise.all([
    safely("booths", () => readBooths(service)),
    safely("printers", () => readPrinters(service)),
    owners("failed jobs", (query) => failedJobs(query, now)),
    owners("stuck jobs", (query) => stuckJobs(query, now)),
    owners("unrouted jobs", unroutedJobs),
    safely("plans", () => readPlans(service)),
    safely("users", () => readEmails(service)),
    safely("received jobs", () =>
      countOf(jobs(service).gte("created_at", dayAgo)),
    ),
    safely("printed jobs", () =>
      countOf(jobs(service).eq("status", "printed").gte("printed_at", dayAgo)),
    ),
  ]);

  const sources = { booths, printers, failed, stuck, unrouted, plans };
  const tallied = tallyRead(sources, now);

  return {
    failed: failed?.length ?? null,
    stuck: stuck?.length ?? null,
    unrouted: unrouted?.length ?? null,
    received,
    printed,
    printers: printers && printerFigures(printers, now),
    vendors: tallied && totalsOf(tallied),
    stuckVendors: tallied && stuckAmong(tallied, emails),
    shops: {
      failed: affected(failed, emails),
      stuck: affected(stuck, emails),
      unrouted: affected(unrouted, emails),
    },
    people: { emails, vendorIds: knownVendors(sources, now) },
  };
}
