import {
  ADMIN_PAGE_SIZE,
  adminActivityRange,
  adminAuditEntry,
  type AdminActivityState,
  type AuditLogEntry,
} from "@merqo/ui/admin";
import { admin } from "@/lib/admin/manifest";
import { readVendorEmail, readVendorRecord } from "@/lib/admin/vendor-rule";
import { uuidSchema } from "@/lib/schemas";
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

// What vendors and their printers write about themselves: admin_id is the vendor.
const VENDOR_ACTIONS = [
  "printer_paired",
  "bridge_disconnected",
  "manual_reprint_triggered",
  "manual_reprint_all",
  "printer_removed",
  "test_print_sent",
  "cloudprnt_mac_mismatch",
];

// Written by a printer's own request, so admin_id is only the booth's owner.
const DEVICE_ACTIONS = new Set(["cloudprnt_mac_mismatch"]);

// Rows only staff actions write, so their whole detail can be believed. Matched
// by exact name: a vendor's row must never pass as one of these.
const STAFF_ACTIONS = new Set([
  ...Object.keys(admin.capabilities),
  "bench_booth_created",
  "bench_booth_renamed",
  "bench_booth_deleted",
  "virtual_printer_started",
]);

// A vendor or a device can put anything in the detail of any other row, so only
// the keys the server itself sets are read. An action not listed has none.
const SERVER_KEYS = new Map([
  ["printer_removed", ["location_id", "connector", "catalog_id"]],
  ["test_print_sent", ["location_id"]],
  ["cloudprnt_mac_mismatch", ["bound", "presented"]],
]);

// What target_id points at, by the start of the action name.
const TARGET_NOUNS: [prefix: string, noun: string][] = [
  ["printkit.bench_booth.", "booth"],
  ["bench_booth_", "booth"],
  ["printkit.virtual_printer.", "booth"],
  ["virtual_printer_", "booth"],
  ["printkit.job.", "job"],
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

type Detail = Partial<Record<string, Json>>;

function trustedDetail({ action, detail }: Row): Detail {
  if (typeof detail !== "object" || detail === null || Array.isArray(detail)) {
    return {};
  }
  if (STAFF_ACTIONS.has(action)) return detail;
  const keys = SERVER_KEYS.get(action) ?? [];
  return Object.fromEntries(keys.map((key) => [key, detail[key]]));
}

function textsOf(detail: Detail): Partial<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(detail).flatMap(([key, value]) =>
      typeof value === "string" && value ? [[key, value]] : [],
    ),
  );
}

function summarise(row: Row, vendorName: string | undefined): string {
  const trusted = trustedDetail(row);
  const detail = textsOf(trusted);
  const parts: string[] = [];
  if (detail.from && detail.to) {
    parts.push(`renamed from "${detail.from}" to "${detail.to}"`);
  }
  for (const [key, words] of SHOWN_KEYS) {
    if (detail[key]) parts.push(`${words} ${detail[key]}`);
  }
  if (trusted.showcase === true) parts.push("showcase booth");
  if (detail.vendorId && !vendorName) parts.push(`vendor ${detail.vendorId}`);
  const noun = TARGET_NOUNS.find(([prefix]) => row.action.startsWith(prefix));
  if (noun && row.target_id) parts.push(`${noun[1]} ${row.target_id}`);
  const line = parts.join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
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

// `known` spares a lookup per person where the caller has every user already.
async function toEntries(
  service: Service,
  rows: Row[],
  known?: Map<string, string>,
): Promise<AuditLogEntry[]> {
  const emails =
    known ??
    (await emailsFor(
      service,
      rows.flatMap((row) => [
        DEVICE_ACTIONS.has(row.action) ? undefined : row.admin_id,
        textsOf(trustedDetail(row)).vendorId,
      ]),
    ));
  return rows.map((row) => {
    const trusted = trustedDetail(row);
    const detail = textsOf(trusted);
    const vendorName = emails.get(detail.vendorId ?? "");
    return adminAuditEntry({
      ...row,
      // The package reads the reason and outcome straight from this.
      detail: trusted,
      actor: DEVICE_ACTIONS.has(row.action)
        ? "System"
        : emails.get(row.admin_id),
      target: detail.label ?? detail.to ?? vendorName ?? null,
      summary: summarise(row, vendorName),
    });
  });
}

// Quoted, because a dot in an action name is filter syntax.
const quoted = (names: Iterable<string>) =>
  [...names].map((name) => `"${name}"`).join(",");

/**
 * Audit rows about one vendor: what they did, and what staff did to them. Only
 * a staff action's `detail.vendorId` counts, since a vendor can write anything
 * in the detail of their own rows. `vendor` goes into the filter string: pass
 * only a checked UUID.
 */
function vendorAuditRows(
  service: Service,
  vendor: string,
  options?: { count: "exact"; head?: boolean },
) {
  return service
    .from("admin_audit")
    .select(COLUMNS, options)
    .or(
      [
        `and(admin_id.eq.${vendor},action.in.(${quoted(VENDOR_ACTIONS)}))`,
        `and(detail->>vendorId.eq.${vendor},action.in.(${quoted(STAFF_ACTIONS)}))`,
      ].join(","),
    );
}

/** The newest rows about one vendor, for their own page. Throws on failure. */
export async function latestVendorActivity(
  service: Service,
  vendor: string,
  limit: number,
): Promise<AuditLogEntry[]> {
  const { data, error } = await vendorAuditRows(service, vendor)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return toEntries(service, data);
}

/** Emails by user id, null when unreadable, and the ids that are vendors. */
export type People = {
  emails: Map<string, string> | null;
  vendorIds: Set<string>;
};

// Links the vendor a row is about: the one who acted, or the one staff acted
// on. Staff who are not vendors have no page to link, and a booth's own name
// keeps its place.
function withVendorLink(
  row: Row,
  entry: AuditLogEntry,
  { emails, vendorIds }: People,
): AuditLogEntry {
  const own =
    VENDOR_ACTIONS.includes(row.action) && !DEVICE_ACTIONS.has(row.action);
  const vendor = own ? row.admin_id : textsOf(trustedDetail(row)).vendorId;
  if (!vendor || !vendorIds.has(vendor)) return entry;
  const email = emails?.get(vendor);
  if (!email || (entry.target && entry.target !== email)) return entry;
  return { ...entry, target: email, targetHref: `/admin/vendors/${vendor}` };
}

/**
 * The newest rows of the whole log, linking vendors to their page, or null when
 * it cannot be read.
 */
export async function latestActivity(
  limit: number,
  people: People,
): Promise<AuditLogEntry[] | null> {
  try {
    const service = await createServiceClient();
    const { data, error } = await service
      .from("admin_audit")
      .select(COLUMNS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    const entries = await toEntries(service, data, people.emails ?? new Map());
    return entries.map((entry, i) => withVendorLink(data[i], entry, people));
  } catch (err) {
    console.error("admin activity read failed", err);
    return null;
  }
}

/**
 * One page of the audit log, everyone's or one vendor's, or null when it cannot
 * be read. A vendor filter that matches no vendor gives no rows.
 */
export async function listActivity(state: AdminActivityState): Promise<{
  rows: AuditLogEntry[];
  total: number;
  vendorName?: string | null;
} | null> {
  try {
    const asked = state.vendor ?? null;
    const unmatched = { rows: [], total: 0, vendorName: null };
    // `?vendor=` is untrusted, so anything but a UUID stops before any query.
    if (asked !== null && !uuidSchema.safeParse(asked).success) {
      return unmatched;
    }
    const vendor = asked?.toLowerCase();
    const service = await createServiceClient();
    let named: { vendorName?: string | null } = {};
    if (vendor) {
      if (!(await readVendorRecord(service, vendor, new Date()))) {
        return unmatched;
      }
      named = { vendorName: await readVendorEmail(service, vendor) };
    }
    const { fromInclusive, toExclusive } = adminActivityRange(state);
    // The page and the past-the-end count must apply the same filters.
    const matching = (options: { count: "exact"; head?: boolean }) => {
      let query = vendor
        ? vendorAuditRows(service, vendor, options)
        : service.from("admin_audit").select(COLUMNS, options);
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
      return { rows: [], total: past.count ?? 0, ...named };
    }
    if (error) throw new Error(error.message);
    const rows = await toEntries(service, data);
    return { rows, total: count ?? 0, ...named };
  } catch (err) {
    console.error("admin activity read failed", err);
    return null;
  }
}
