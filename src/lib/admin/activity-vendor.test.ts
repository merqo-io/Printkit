import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_UNRECOGNISED_VENDOR,
  type AdminActivityState,
} from "@merqo/ui/admin";

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import { latestVendorActivity, listActivity } from "./activity";
import { booth, uuid, vendorDb } from "./vendor-fixtures.test-support";

const VENDOR = uuid(1);
const OTHER = uuid(2);
const STAFF = uuid(3);
const NONE: AdminActivityState = {
  action: null,
  from: null,
  to: null,
  page: 1,
};

let next = 0;
const row = (
  action: string,
  admin_id: string,
  detail: unknown = null,
  at = 1,
) => ({
  id: `row-${++next}`,
  admin_id,
  action,
  target_id: null,
  detail,
  created_at: `2026-12-${String(at).padStart(2, "0")}T02:00:00Z`,
});

const VENDOR_ACTIONS = [
  "printer_paired",
  "bridge_disconnected",
  "manual_reprint_triggered",
  "manual_reprint_all",
  "printer_removed",
  "test_print_sent",
  "cloudprnt_mac_mismatch",
];
const STAFF_ACTIONS = [
  "printkit.bench_booth.create",
  "printkit.virtual_printer.start",
  "bench_booth_created",
  "virtual_printer_started",
];

function use(
  audit: ReturnType<typeof row>[],
  failures: Parameters<typeof vendorDb>[2] = {},
) {
  const db = vendorDb(
    { print_locations: [booth(VENDOR)], admin_audit: audit },
    { [VENDOR]: "vendor@example.test", [STAFF]: "staff@example.test" },
    failures,
  );
  createServiceClient.mockResolvedValue(db.client);
  return db;
}
const actionsFor = async (vendor: string) =>
  (await listActivity({ ...NONE, vendor }))!.rows.map((r) => r.action).sort();

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the vendor filter", () => {
  it("shows what the vendor did and what staff did to them", async () => {
    use([
      ...VENDOR_ACTIONS.map((action) => row(action, VENDOR)),
      ...STAFF_ACTIONS.map((action) =>
        row(action, STAFF, { vendorId: VENDOR }),
      ),
    ]);
    expect(await actionsFor(VENDOR)).toEqual(
      [...VENDOR_ACTIONS, ...STAFF_ACTIONS].sort(),
    );
  });

  // A dot is filter syntax to PostgREST, and the stand-in reads bare names too,
  // so the string itself is checked.
  it("quotes every action name in the filter it sends", async () => {
    const db = use([]);
    await latestVendorActivity(await createServiceClient(), VENDOR, 10);
    const lists = [...db.ors.at(-1)!.matchAll(/in\.\(([^)]*)\)/g)].map((m) =>
      m[1].split(","),
    );
    expect(lists).toHaveLength(2);
    expect(lists.flat()).toContain('"printkit.bench_booth.create"');
    for (const name of lists.flat()) expect(name).toMatch(/^"[a-z_.]+"$/);
  });

  it("leaves out other vendors, staff bench rows and forged details", async () => {
    use([
      row("printer_removed", OTHER),
      row("printkit.virtual_printer.start", STAFF, { vendorId: OTHER }),
      row("printkit.bench_booth.create", STAFF, { label: "Desk" }),
      // Written by another vendor, who chose the detail.
      ...VENDOR_ACTIONS.map((action) =>
        row(action, OTHER, { vendorId: VENDOR }),
      ),
      row("something_else", OTHER, { vendorId: VENDOR }),
      row("something_else", VENDOR),
      // A staff action name under the vendor's own id is not theirs by itself.
      row("bench_booth_created", VENDOR),
    ]);
    expect(await actionsFor(VENDOR)).toEqual([]);
    expect(
      await latestVendorActivity(await createServiceClient(), VENDOR, 10),
    ).toEqual([]);
  });

  it("names the vendor and keeps the other filters", async () => {
    use([
      row("printer_removed", VENDOR, null, 1),
      row("test_print_sent", VENDOR, null, 2),
      row("printer_removed", OTHER, null, 2),
    ]);
    const result = await listActivity({
      ...NONE,
      vendor: VENDOR.toUpperCase(),
      action: "printer_removed",
    });
    expect(result).toMatchObject({
      total: 1,
      vendorName: "vendor@example.test",
    });
    expect(
      (await listActivity({ ...NONE, vendor: VENDOR, from: "2026-12-02" }))!
        .total,
    ).toBe(1);
  });

  it("counts a page past the end with the vendor filter", async () => {
    use([
      row("printer_removed", VENDOR),
      row("printer_removed", OTHER),
      row("printer_removed", OTHER),
    ]);
    expect(await listActivity({ ...NONE, vendor: VENDOR, page: 4 })).toEqual({
      rows: [],
      total: 1,
      vendorName: "vendor@example.test",
    });
  });

  it.each([
    "",
    ADMIN_UNRECOGNISED_VENDOR,
    "vendor@example.test",
    `${VENDOR},action.neq.x`,
    `${VENDOR}),or(id.neq.x`,
  ])("shows nothing and reads nothing for %j", async (vendor) => {
    use([row("printer_removed", VENDOR)]);
    expect(await listActivity({ ...NONE, vendor })).toEqual({
      rows: [],
      total: 0,
      vendorName: null,
    });
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it("shows nothing for an account that is not a vendor", async () => {
    const db = use([row("printer_removed", STAFF)]);
    expect(await listActivity({ ...NONE, vendor: STAFF })).toEqual({
      rows: [],
      total: 0,
      vendorName: null,
    });
    expect(db.log).not.toContain("admin_audit.select");
  });

  it("is null when the vendor cannot be checked", async () => {
    use([], { "print_locations.select": { message: "boom" } });
    expect(await listActivity({ ...NONE, vendor: VENDOR })).toBeNull();
  });
});
