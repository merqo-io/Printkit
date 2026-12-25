import {
  ADMIN_PAGE_SIZE,
  adminActivityRange,
  adminAuditEntry,
  type AdminActivityState,
  type AuditLogEntry,
} from "@merqo/ui/admin";
import { createServiceClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/types";

type Service = Awaited<ReturnType<typeof createServiceClient>>;
type Row = {
  id: string;
  admin_id: string;
  action: string;
  target_id: string | null;
  detail: Json | null;
  created_at: string;
};

const COLUMNS = "id, admin_id, action, target_id, detail, created_at";

// Written by a printer's own request, so admin_id is only the booth's owner.
const DEVICE_ACTIONS = new Set(["cloudprnt_mac_mismatch"]);

// What target_id points at, by the start of the action name.
const TARGET_NOUNS: [prefix: string, noun: string][] = [
  ["printkit.bench_booth.", "booth"],
  ["bench_booth_", "booth"],
  ["printkit.virtual_printer.", "booth"],
  ["virtual_printer_", "booth"],
  ["printer_removed", "printer"],
  ["cloudprnt_", "printer"],
  ["test_print_", "job"],
  ["manual_reprint_", "job"],
];

// An allowlist, so a secret stored under some other key is never shown.
const SHOWN_KEYS: [key: string, words: string][] = [
  ["printerId", "printer"],
  ["location_id", "booth"],
  ["connector", "connector"],
  ["catalog_id", "model"],
  ["bound", "bound to"],
  ["presented", "presented"],
];

function textsOf(detail: Json | null): Partial<Record<string, string>> {
  if (typeof detail !== "object" || detail === null || Array.isArray(detail)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(detail).flatMap(([key, value]) =>
      typeof value === "string" && value ? [[key, value]] : [],
    ),
  );
}

function summarise(row: Row, vendorName: string | undefined): string {
  const detail = textsOf(row.detail);
  const parts: string[] = [];
  if (detail.from && detail.to) {
    parts.push(`renamed from "${detail.from}" to "${detail.to}"`);
  }
  for (const [key, words] of SHOWN_KEYS) {
    if (detail[key]) parts.push(`${words} ${detail[key]}`);
  }
  if (isShowcase(row.detail)) parts.push("showcase booth");
  if (detail.vendorId && !vendorName) parts.push(`vendor ${detail.vendorId}`);
  const noun = TARGET_NOUNS.find(([prefix]) => row.action.startsWith(prefix));
  if (noun && row.target_id) parts.push(`${noun[1]} ${row.target_id}`);
  const line = parts.join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function isShowcase(detail: Json | null): boolean {
  return (
    typeof detail === "object" &&
    detail !== null &&
    !Array.isArray(detail) &&
    detail.showcase === true
  );
}

// An id with no readable email is left out, and the entry shows the id.
async function emailsFor(service: Service, ids: (string | undefined)[]) {
  const emails = new Map<string, string>();
  const unique = new Set(ids.filter((id): id is string => Boolean(id)));
  await Promise.all(
    [...unique].map(async (id) => {
      try {
        const { data } = await service.auth.admin.getUserById(id);
        if (data.user?.email) emails.set(id, data.user.email);
      } catch (err) {
        console.error("admin activity user read failed", err);
      }
    }),
  );
  return emails;
}

async function toEntries(
  service: Service,
  rows: Row[],
): Promise<AuditLogEntry[]> {
  const emails = await emailsFor(
    service,
    rows.flatMap((row) => [
      DEVICE_ACTIONS.has(row.action) ? undefined : row.admin_id,
      textsOf(row.detail).vendorId,
    ]),
  );
  return rows.map((row) => {
    const detail = textsOf(row.detail);
    const vendorName = emails.get(detail.vendorId ?? "");
    return adminAuditEntry({
      ...row,
      actor: DEVICE_ACTIONS.has(row.action)
        ? "System"
        : emails.get(row.admin_id),
      target: detail.label ?? detail.to ?? vendorName ?? null,
      summary: summarise(row, vendorName),
    });
  });
}

/** One page of the audit log, or null when it cannot be read. */
export async function listActivity(
  state: AdminActivityState,
): Promise<{ rows: AuditLogEntry[]; total: number } | null> {
  try {
    const service = await createServiceClient();
    const { fromInclusive, toExclusive } = adminActivityRange(state);
    // The page and the past-the-end count must apply the same filters.
    const matching = (options: { count: "exact"; head?: boolean }) => {
      let query = service.from("admin_audit").select(COLUMNS, options);
      if (state.action) query = query.eq("action", state.action);
      if (fromInclusive) query = query.gte("created_at", fromInclusive);
      if (toExclusive) query = query.lt("created_at", toExclusive);
      return query;
    };
    const start = (state.page - 1) * ADMIN_PAGE_SIZE;
    const { data, count, error } = await matching({ count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + ADMIN_PAGE_SIZE - 1);

    // PostgREST refuses an offset beyond the last row, and gives no count.
    if (error?.code === "PGRST103") {
      const past = await matching({ count: "exact", head: true });
      if (past.error) throw new Error(past.error.message);
      return { rows: [], total: past.count ?? 0 };
    }
    if (error) throw new Error(error.message);
    return { rows: await toEntries(service, data), total: count ?? 0 };
  } catch (err) {
    console.error("admin activity read failed", err);
    return null;
  }
}
