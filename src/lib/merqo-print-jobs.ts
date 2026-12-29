import type { AdminAuthUser } from "@/lib/list-all-users";
import type { ServiceClient } from "@/lib/ops-events";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

export const PRINT_JOB_STATUSES = [
  "queued",
  "sent",
  "printed",
  "failed",
] as const;
export type PrintJobStatus = (typeof PRINT_JOB_STATUSES)[number];

export type MerqoPrintJob = {
  id: string;
  vendorEmail: string | null;
  status: PrintJobStatus;
  sourceKit: string | null;
  sourceRef: string | null;
  locationLabel: string | null;
  locationRef: string | null;
  printerName: string | null;
  failureReason: string | null;
  createdAt: string;
  sentAt: string | null;
  printedAt: string | null;
  requeuedAt: string | null;
};

export type PrintJobCounts = Record<PrintJobStatus, number>;

type JobRow = {
  id: string;
  vendor_id: string;
  status: PrintJobStatus;
  source_kit: string | null;
  source_ref: string | null;
  location_id: string | null;
  location_ref: string | null;
  failure_reason: string | null;
  created_at: string;
  sent_at: string | null;
  printed_at: string | null;
  requeued_at: string | null;
};

type NamedRow = { id: string; label: string | null };
type PrinterRow = { location_id: string; display_name: string | null };

const DAY_MS = 86_400_000;
const JOB_COLUMNS =
  "id, vendor_id, status, source_kit, source_ref, location_id, location_ref, failure_reason, created_at, sent_at, printed_at, requeued_at";

export type PrintJobsResult =
  | { error: string }
  | { error: null; jobs: MerqoPrintJob[]; counts: PrintJobCounts };

export async function readPrintJobs(
  supabase: ServiceClient,
  opts: {
    users: AdminAuthUser[];
    vendorId?: string;
    status?: PrintJobStatus;
    limit: number;
    nowMs: number;
  },
): Promise<PrintJobsResult> {
  const since = new Date(opts.nowMs - DAY_MS).toISOString();

  let jobsQuery = supabase
    .from("print_jobs")
    .select(JOB_COLUMNS)
    .neq("source_kit", BENCH_SOURCE_KIT)
    .order("created_at", { ascending: false })
    .limit(opts.limit);
  if (opts.vendorId) jobsQuery = jobsQuery.eq("vendor_id", opts.vendorId);
  if (opts.status) jobsQuery = jobsQuery.eq("status", opts.status);

  const countQueries = PRINT_JOB_STATUSES.map((status) => {
    let q = supabase
      .from("print_jobs")
      .select("id", { count: "exact", head: true })
      .neq("source_kit", BENCH_SOURCE_KIT)
      .eq("status", status)
      .gte("created_at", since);
    if (opts.vendorId) q = q.eq("vendor_id", opts.vendorId);
    return q;
  });

  const [jobsRes, ...countRes] = await Promise.all([
    jobsQuery,
    ...countQueries,
  ]);
  if (jobsRes.error) return { error: jobsRes.error.message };
  const countErr = countRes.find((r) => r.error);
  if (countErr?.error) return { error: countErr.error.message };

  const rows = (jobsRes.data ?? []) as unknown as JobRow[];
  const locationIds = [
    ...new Set(rows.map((r) => r.location_id).filter((v): v is string => !!v)),
  ];

  const labels = new Map<string, string | null>();
  const printers = new Map<string, string | null>();
  if (locationIds.length > 0) {
    const [locRes, printerRes] = await Promise.all([
      supabase
        .from("print_locations")
        .select("id, label")
        .in("id", locationIds),
      supabase
        .from("printers")
        .select("location_id, display_name")
        .in("location_id", locationIds),
    ]);
    if (locRes.error) return { error: locRes.error.message };
    if (printerRes.error) return { error: printerRes.error.message };
    for (const l of (locRes.data ?? []) as unknown as NamedRow[])
      labels.set(l.id, l.label);
    for (const p of (printerRes.data ?? []) as unknown as PrinterRow[])
      printers.set(p.location_id, p.display_name);
  }

  const emails = new Map(opts.users.map((u) => [u.id, u.email]));
  const jobs = rows.map((r) => ({
    id: r.id,
    vendorEmail: emails.get(r.vendor_id) ?? null,
    status: r.status,
    sourceKit: r.source_kit,
    sourceRef: r.source_ref,
    locationLabel: r.location_id ? (labels.get(r.location_id) ?? null) : null,
    locationRef: r.location_ref,
    printerName: r.location_id ? (printers.get(r.location_id) ?? null) : null,
    failureReason: r.failure_reason,
    createdAt: r.created_at,
    sentAt: r.sent_at,
    printedAt: r.printed_at,
    requeuedAt: r.requeued_at,
  }));

  const counts = Object.fromEntries(
    PRINT_JOB_STATUSES.map((s, i) => [s, countRes[i].count ?? 0]),
  ) as PrintJobCounts;

  return { error: null, jobs, counts };
}
