// Reads behind the staff vendor list and vendor page. Both throw on a failed
// read, so a page never shows part of the data or a zero it did not count.
// Job payloads, callback URLs and device references are never selected.
import {
  sliceAdminPage,
  type AdminVendorListState,
  type AdminVendorRow,
} from "@merqo/ui/admin";
import { latestVendorActivity } from "@/lib/admin/activity";
import {
  DAY_MS,
  failedJobs,
  realJobs,
  stuckJobs,
  unroutedJobs,
} from "@/lib/admin/job-filters";
import { KEYSET_PAGE, readAll } from "@/lib/admin/read-all";
import {
  ENTITLEMENT_COLUMNS,
  needsAttention,
  planOf,
  readVendorEmail,
  readVendorRecord,
  type Attention,
  type Plan,
} from "@/lib/admin/vendor-rule";
import {
  RECENT_JOB_DAYS,
  statusRank,
  vendorStatus,
  type VendorStatus,
} from "@/lib/admin/vendor-status";
import { listAllUsers } from "@/lib/list-all-users";
import { uuidSchema } from "@/lib/schemas";
import { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

const VENDOR_JOB_LIMIT = 15;
const VENDOR_ACTIVITY_LIMIT = 10;

type Service = Awaited<ReturnType<typeof createServiceClient>>;

export type VendorListRow = AdminVendorRow & {
  status: VendorStatus;
  plan: Plan;
  booths: number;
  printers: number;
  recentJobs: number;
  /** Why the vendor needs a look, or null when nothing does. */
  reason: string | null;
};

const recentSince = (now: Date) =>
  new Date(now.getTime() - RECENT_JOB_DAYS * DAY_MS).toISOString();

function countBy<T>(rows: T[], key: (row: T) => string | undefined) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const id = key(row);
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

function jobOwners(service: Service) {
  return realJobs(service.from("print_jobs").select("id, vendor_id"));
}

/** The vendor of every real job `narrow` matches, one row per job. */
export function readJobOwners(
  service: Service,
  narrow: (query: ReturnType<typeof jobOwners>) => ReturnType<typeof jobOwners>,
) {
  return readAll("id", (after) =>
    narrow(jobOwners(service)).gt("id", after).order("id").limit(KEYSET_PAGE),
  );
}

const readRecentJobOwners = (service: Service, now: Date) =>
  readJobOwners(service, (query) => query.gte("created_at", recentSince(now)));

export const readBooths = (service: Service) =>
  readAll("id", (after) =>
    service
      .from("print_locations")
      .select("id, vendor_id, created_at")
      .neq("source_kit", BENCH_SOURCE_KIT)
      .gt("id", after)
      .order("id")
      .limit(KEYSET_PAGE),
  );

// Bench printers belong to no vendor, so they are left out of every figure.
export const readPrinters = (service: Service) =>
  readAll("id", (after) =>
    service
      .from("printers")
      // printers has two foreign keys to print_locations, so name one.
      .select(
        "id, location_id, catalog_id, last_seen_at, print_locations!printers_location_id_fkey!inner(source_kit)",
      )
      .neq("print_locations.source_kit", BENCH_SOURCE_KIT)
      .gt("id", after)
      .order("id")
      .limit(KEYSET_PAGE),
  );

export const readPlans = (service: Service) =>
  readAll("vendor_id", (after) =>
    service
      .from("vendor_entitlements")
      .select(ENTITLEMENT_COLUMNS)
      .gt("vendor_id", after)
      .order("vendor_id")
      .limit(KEYSET_PAGE),
  );

export type VendorSources = {
  booths: Awaited<ReturnType<typeof readBooths>>;
  printers: Awaited<ReturnType<typeof readPrinters>>;
  failed: Awaited<ReturnType<typeof readJobOwners>>;
  stuck: Awaited<ReturnType<typeof readJobOwners>>;
  unrouted: Awaited<ReturnType<typeof readJobOwners>>;
  recent: Awaited<ReturnType<typeof readJobOwners>>;
  plans: Awaited<ReturnType<typeof readPlans>>;
};

function reasonFor(
  status: VendorStatus,
  troubles: Attention,
  hasBooth: boolean,
) {
  if (status === "attention") {
    const { failed, stuck, unrouted } = troubles;
    const jobs = (n: number) => `${n} ${n === 1 ? "job" : "jobs"}`;
    return [
      failed && `${jobs(failed)} failed in the last 24 hours`,
      stuck && `${jobs(stuck)} stuck waiting to print right now`,
      unrouted && `${jobs(unrouted)} waiting with no booth right now`,
    ]
      .filter(Boolean)
      .join(", ");
  }
  if (status === "stuck") {
    return hasBooth ? "No printer set up" : "No booth yet";
  }
  if (status === "quiet") {
    return `No print jobs in the last ${RECENT_JOB_DAYS} days`;
  }
  return null;
}

/** Who is a vendor: a booth of their own, a troubled job, or label access. */
export function vendorIdsOf(
  {
    booths,
    failed,
    stuck,
    unrouted,
    plans,
  }: Pick<VendorSources, "booths" | "failed" | "stuck" | "unrouted" | "plans">,
  now: Date,
) {
  return new Set([
    ...[...booths, ...failed, ...stuck, ...unrouted].map((r) => r.vendor_id),
    ...plans.flatMap((row) =>
      planOf(row, now).kind === "free" ? [] : [row.vendor_id],
    ),
  ]);
}

/** Every vendor with their status, from rows already read. */
export function tallyVendors(sources: VendorSources, now: Date) {
  const { booths, printers, recent, plans } = sources;
  const boothOwner = new Map(booths.map((b) => [b.id, b.vendor_id]));
  const boothCounts = countBy(booths, (b) => b.vendor_id);
  // A printer whose booth is not a vendor's has no owner here.
  const printerCounts = countBy(printers, (p) => boothOwner.get(p.location_id));
  const recentCounts = countBy(recent, (job) => job.vendor_id);
  const failed = countBy(sources.failed, (job) => job.vendor_id);
  const stuck = countBy(sources.stuck, (job) => job.vendor_id);
  const unrouted = countBy(sources.unrouted, (job) => job.vendor_id);
  const planById = new Map(
    plans.map((row) => [row.vendor_id, planOf(row, now)]),
  );
  const firstBooths = new Map<string, string>();
  for (const { vendor_id, created_at } of booths) {
    const first = firstBooths.get(vendor_id);
    if (!first || Date.parse(created_at) < Date.parse(first)) {
      firstBooths.set(vendor_id, created_at);
    }
  }

  const ids = vendorIdsOf(sources, now);
  return [...ids].map((id) => {
    const troubles = {
      failed: failed.get(id) ?? 0,
      stuck: stuck.get(id) ?? 0,
      unrouted: unrouted.get(id) ?? 0,
    };
    const status = vendorStatus(
      {
        needsAttention: needsAttention(troubles),
        firstBoothAt: firstBooths.get(id) ?? null,
        hasPrinter: printerCounts.has(id),
        recentJobs: recentCounts.get(id) ?? 0,
      },
      now,
    );
    return {
      id,
      plan: planById.get(id) ?? { kind: "free" as const },
      booths: boothCounts.get(id) ?? 0,
      printers: printerCounts.get(id) ?? 0,
      recentJobs: recentCounts.get(id) ?? 0,
      status,
      reason: reasonFor(status, troubles, boothCounts.has(id)),
    };
  });
}

/**
 * One page of vendors, most urgent first, then by name. Status is derived from
 * several tables, so matching, ordering and paging happen here.
 */
export async function listVendors(
  { q, status, page }: AdminVendorListState,
  now: Date = new Date(),
) {
  const service = await createServiceClient();
  const [booths, printers, failed, stuck, unrouted, recent, plans, users] =
    await Promise.all([
      readBooths(service),
      readPrinters(service),
      readJobOwners(service, (query) => failedJobs(query, now)),
      readJobOwners(service, (query) => stuckJobs(query, now)),
      readJobOwners(service, unroutedJobs),
      readRecentJobOwners(service, now),
      readPlans(service),
      listAllUsers(service),
    ]);
  if (!users.data) throw new Error(users.error?.message ?? "no users returned");

  const emails = new Map(users.data.users.map((u) => [u.id, u.email]));
  const needle = q.toLowerCase();
  const rows: VendorListRow[] = tallyVendors(
    { booths, printers, failed, stuck, unrouted, recent, plans },
    now,
  )
    .map((vendor) => ({
      ...vendor,
      name: emails.get(vendor.id) || vendor.id,
      href: `/admin/vendors/${vendor.id}`,
    }))
    .filter(
      (row) =>
        row.name.toLowerCase().includes(needle) &&
        (!status || row.status === status),
    )
    .sort(
      (a, b) =>
        statusRank(a.status) - statusRank(b.status) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
  return sliceAdminPage(rows, page);
}

/**
 * One vendor's page, or undefined when the id is not a vendor's. `input` comes
 * from the URL, so only a UUID reaches a query.
 */
export async function loadVendor(input: string, now: Date = new Date()) {
  const parsed = uuidSchema.safeParse(input);
  if (!parsed.success) return undefined;
  const id = parsed.data.toLowerCase();

  const service = await createServiceClient();
  const record = await readVendorRecord(service, id, now);
  if (!record) return undefined;

  const jobs = <const C extends string>(
    columns: C,
    options?: { count: "exact"; head: true },
  ) =>
    realJobs(service.from("print_jobs").select(columns, options)).eq(
      "vendor_id",
      id,
    );
  const [printers, recentCount, latest, email, activity] = await Promise.all([
    readAll("id", (after) =>
      service
        .from("printers")
        .select(
          "id, location_id, display_name, catalog_id, connector, last_seen_at",
        )
        .eq("vendor_id", id)
        .gt("id", after)
        .order("id")
        .limit(KEYSET_PAGE),
    ),
    jobs("id", { count: "exact", head: true }).gte(
      "created_at",
      recentSince(now),
    ),
    jobs("id, status, source_kit, failure_reason, location_id, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(VENDOR_JOB_LIMIT),
    readVendorEmail(service, id),
    latestVendorActivity(service, id, VENDOR_ACTIVITY_LIMIT),
  ]);
  if (recentCount.error || recentCount.count === null) {
    throw new Error(recentCount.error?.message ?? "no count returned");
  }
  if (latest.error) throw new Error(latest.error.message);

  const booths = record.booths
    .sort(
      (a, b) =>
        Date.parse(a.created_at) - Date.parse(b.created_at) ||
        a.id.localeCompare(b.id),
    )
    .map((booth) => ({
      ...booth,
      printers: printers.filter((p) => p.location_id === booth.id),
    }));
  const printerCount = booths.reduce((sum, b) => sum + b.printers.length, 0);
  const labels = new Map(booths.map((b) => [b.id, b.label]));
  const firstBoothAt = booths[0]?.created_at ?? null;
  const status = vendorStatus(
    {
      needsAttention: needsAttention(record.attention),
      firstBoothAt,
      hasPrinter: printerCount > 0,
      recentJobs: recentCount.count,
    },
    now,
  );

  return {
    id,
    email,
    name: email || id,
    plan: record.plan,
    attention: record.attention,
    status,
    reason: reasonFor(status, record.attention, booths.length > 0),
    firstBoothAt,
    booths,
    printerCount,
    recentJobCount: recentCount.count,
    jobs: latest.data.map((job) => ({
      ...job,
      booth: labels.get(job.location_id ?? "") ?? null,
    })),
    activity,
  };
}

export type VendorDetail = NonNullable<Awaited<ReturnType<typeof loadVendor>>>;
