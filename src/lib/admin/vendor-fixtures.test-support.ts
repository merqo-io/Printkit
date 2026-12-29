// Made-up rows for the vendor reads, over the in-memory service client.
import { fakeDb, type Row } from "./fake-db.test-support";

export const NOW = new Date("2026-12-25T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
export const ago = (days: number) =>
  new Date(NOW.getTime() - days * DAY).toISOString();

/** A version 4 UUID that sorts by `n`. */
export const uuid = (n: number) =>
  `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

let next = 1000;
const id = () => uuid(++next);

export const booth = (vendor_id: string, over: Row = {}): Row => ({
  id: id(),
  vendor_id,
  label: "Stall",
  source_kit: "qkit",
  active: true,
  created_at: ago(30),
  ...over,
});

export const printer = (at: Row, over: Row = {}): Row => ({
  id: id(),
  location_id: at.id,
  vendor_id: at.vendor_id,
  display_name: "Counter printer",
  catalog_id: "niimbot-b1",
  connector: "bridge",
  last_seen_at: null,
  device_ref: "device-secret",
  ...over,
});

export const job = (vendor_id: string, over: Row = {}): Row => ({
  id: id(),
  vendor_id,
  status: "printed",
  source_kit: "qkit",
  failure_reason: null,
  location_id: null,
  created_at: ago(1),
  sent_at: null,
  requeued_at: null,
  payload: { customer: "Private Person" },
  ...over,
});

export const entitlement = (vendor_id: string, over: Row = {}): Row => ({
  vendor_id,
  tier: "paid",
  valid_until: null,
  event_pass_starts_at: null,
  event_pass_ends_at: null,
  ...over,
});

export function vendorDb(
  tables: Record<string, Row[]>,
  emails: Record<string, string | null> = {},
  failures: Parameters<typeof fakeDb>[1] = {},
) {
  const db = fakeDb(
    {
      print_locations: [],
      printers: [],
      print_jobs: [],
      vendor_entitlements: [],
      admin_audit: [],
      ...tables,
    },
    failures,
  );
  const user = (userId: string) => ({
    id: userId,
    email: emails[userId] ?? undefined,
  });
  const admin = {
    listUsers: async () => ({
      data: { users: Object.keys(emails).map(user) },
      error: null as { message: string } | null,
    }),
    getUserById: async (userId: string) => ({
      data: { user: user(userId) },
      error: null as { message: string } | null,
    }),
  };
  return { ...db, client: { ...db.client, auth: { admin } } };
}
