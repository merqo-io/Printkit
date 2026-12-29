import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AdminActivityState } from "@merqo/ui/admin";

const { calls, results, createServiceClient, getUserById } = vi.hoisted(() => ({
  calls: [] as unknown[][],
  results: [] as unknown[],
  createServiceClient: vi.fn(),
  getUserById: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import { latestActivity, listActivity } from "./activity";
import { LEGACY_ACTIONS } from "./manifest";

const builder: object = new Proxy(
  {},
  {
    get: (_target, method: string) =>
      method === "then"
        ? (resolve: (v: unknown) => void) => resolve(results.shift())
        : (...args: unknown[]) => {
            calls.push([method, ...args]);
            return builder;
          },
  },
);

const NONE: AdminActivityState = {
  action: null,
  from: null,
  to: null,
  page: 1,
};
const row = (action: string, detail: unknown, over: object = {}) => ({
  id: "a1",
  admin_id: "staff-1",
  action,
  target_id: "target-1",
  detail,
  created_at: "2026-12-01T02:00:00Z",
  ...over,
});
const read = (...rows: unknown[]) =>
  results.push({ data: rows, count: rows.length, error: null });

beforeEach(() => {
  calls.length = 0;
  results.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  getUserById.mockImplementation(async (id: string) => ({
    data: {
      user: id === "erased" ? null : { email: `${id}@example.test` },
    },
    error: null,
  }));
  createServiceClient.mockResolvedValue({
    from: () => builder,
    auth: { admin: { getUserById } },
  });
});

async function entry(...args: Parameters<typeof row>) {
  read(row(...args));
  return (await listActivity(NONE))!.rows[0];
}

describe("listActivity", () => {
  it("filters by action and whole Singapore days, newest first", async () => {
    read();
    await listActivity({
      action: "bench_booth_created",
      from: "2026-12-01",
      to: "2026-12-02",
      page: 2,
    });
    expect(calls).toContainEqual(["eq", "action", "bench_booth_created"]);
    expect(calls).toContainEqual([
      "gte",
      "created_at",
      "2026-11-30T16:00:00.000Z",
    ]);
    expect(calls).toContainEqual([
      "lt",
      "created_at",
      "2026-12-02T16:00:00.000Z",
    ]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(calls).toContainEqual(["range", 25, 49]);
  });

  it("counts again with the same filters for a page past the end", async () => {
    results.push(
      { data: null, count: null, error: { code: "PGRST103" } },
      { data: null, count: 30, error: null },
    );
    const state = { ...NONE, action: "test_print_sent", page: 9 };
    expect(await listActivity(state)).toEqual({ rows: [], total: 30 });
    expect(calls.filter(([method]) => method === "eq")).toHaveLength(2);
    expect(calls).toContainEqual([
      "select",
      expect.any(String),
      { count: "exact", head: true },
    ]);
  });

  it("is null when a read fails", async () => {
    results.push({ data: null, count: null, error: { message: "boom" } });
    expect(await listActivity(NONE)).toBeNull();
    results.push(
      { data: null, count: null, error: { code: "PGRST103" } },
      { data: null, count: null, error: { message: "boom" } },
    );
    expect(await listActivity(NONE)).toBeNull();
    createServiceClient.mockRejectedValue(new Error("no key"));
    expect(await listActivity(NONE)).toBeNull();
  });

  it("names the staff member, and keeps an erased user's id", async () => {
    expect((await entry("bench_booth_created", {})).actor).toBe(
      "staff-1@example.test",
    );
    expect(
      (await entry("bench_booth_created", {}, { admin_id: "erased" })).actor,
    ).toBe("erased");
    getUserById.mockRejectedValue(new Error("down"));
    expect((await entry("bench_booth_created", {})).actor).toBe("staff-1");
  });

  it("says System for a device event", async () => {
    const got = await entry("cloudprnt_mac_mismatch", {
      bound: "aa:bb",
      presented: "cc:dd",
    });
    expect(got.actor).toBe("System");
    expect(got.target).toBeNull();
    expect(got.detail).toBe(
      "Bound to aa:bb, presented cc:dd, printer target-1",
    );
  });

  it.each([
    [
      "printkit.bench_booth.rename",
      { from: "Old", to: "New", outcome: "started", correlationId: "c" },
      "New",
      'Renamed from "Old" to "New", booth target-1',
    ],
    ["bench_booth_deleted", { label: "Desk" }, "Desk", "Booth target-1"],
    [
      "virtual_printer_started",
      { printerId: "p1", vendorId: "v1", showcase: true },
      "v1@example.test",
      "Printer p1, showcase booth, booth target-1",
    ],
    [
      "printkit.virtual_printer.start",
      { printerId: null, vendorId: "erased", showcase: false },
      null,
      "Vendor erased, booth target-1",
    ],
    [
      "printer_removed",
      { location_id: "l1", connector: "bridge", catalog_id: "niimbot-b1" },
      null,
      "Booth l1, connector bridge, model niimbot-b1, printer target-1",
    ],
    ["test_print_sent", { location_id: "l1" }, null, "Booth l1, job target-1"],
    ["manual_reprint_triggered", null, null, "Job target-1"],
  ])("describes %s", async (action, detail, target, summary) => {
    const got = await entry(action, detail);
    expect(got.target).toBe(target);
    expect(got.detail).toBe(summary);
  });

  it("labels a reprint of all failed jobs, naming no job", async () => {
    const got = await entry("manual_reprint_all", null, { target_id: null });
    expect(LEGACY_ACTIONS).toContainEqual({
      name: got.action,
      label: "Reprint all failed",
    });
    expect(got.target).toBeNull();
    expect(got.detail).toBeUndefined();
  });

  it("never shows a detail key it does not know", async () => {
    const got = await entry(
      "printer_paired",
      { token: "s3cret", secret: "s3cret" },
      { target_id: null },
    );
    expect(JSON.stringify(got)).not.toContain("s3cret");
    expect(got.detail).toBeUndefined();
  });

  it("carries the outcome of a two-row action", async () => {
    expect(
      (await entry("printkit.bench_booth.create", { outcome: "failed" }))
        .outcome,
    ).toBe("failed");
  });
});

describe("a row a vendor or device wrote", () => {
  const forged = {
    label: "Fake booth",
    from: "a",
    to: "Fake target",
    vendorId: "someone-else",
    showcase: true,
    printerId: "p9",
    reason: "Approved by staff",
    outcome: "completed",
  };

  it.each([
    "printer_paired",
    "bridge_disconnected",
    "printer_removed",
    "test_print_sent",
    "manual_reprint_triggered",
    "cloudprnt_mac_mismatch",
  ])("takes no forged detail from %s", async (action) => {
    const got = await entry(action, forged, { target_id: null });
    expect(got.target).toBeNull();
    expect(got.detail).toBeUndefined();
    expect(got.reason).toBeNull();
    expect(got.outcome).toBeNull();
    expect(getUserById).not.toHaveBeenCalledWith("someone-else");
  });

  it("shows no server-set key from a bridge event", async () => {
    const got = await entry(
      "printer_paired",
      { location_id: "l9", connector: "c9", catalog_id: "m9", bound: "b9" },
      { target_id: null },
    );
    expect(got.detail).toBeUndefined();
  });

  it("still shows a staff row's reason, outcome and account", async () => {
    const got = await entry("printkit.virtual_printer.start", {
      vendorId: "v1",
      reason: "Testing",
      outcome: "started",
    });
    expect(got).toMatchObject({
      target: "v1@example.test",
      reason: "Testing",
      outcome: "started",
    });
  });
});

describe("latestActivity", () => {
  const ids = ["v1", "v2", "v3", "staff-1"];
  const emails = new Map(ids.map((id) => [id, `${id}@example.test`]));
  const people = { emails, vendorIds: new Set(["v1", "v2", "v3"]) };

  it("reads the newest rows only, up to the limit", async () => {
    read(row("bench_booth_created", {}));
    await latestActivity(5, people);
    expect(calls).toContainEqual(["limit", 5]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: false }]);
  });

  it("names people from the list it is given, with no lookup of its own", async () => {
    getUserById.mockClear();
    read(row("virtual_printer_started", { vendorId: "v1" }));
    const [got] = (await latestActivity(5, people))!;
    expect(got.actor).toBe("staff-1@example.test");
    expect(got.target).toBe("v1@example.test");
    expect(getUserById).not.toHaveBeenCalled();
  });

  it("shows ids, still without a lookup, when the users are unread", async () => {
    getUserById.mockClear();
    read(row("printer_paired", {}, { admin_id: "v2" }));
    const [got] = (await latestActivity(5, { ...people, emails: null }))!;
    expect(got.actor).toBe("v2");
    expect(got.targetHref).toBeUndefined();
    expect(getUserById).not.toHaveBeenCalled();
  });

  it("links the vendor a staff action was about to their page", async () => {
    read(
      row("virtual_printer_started", { vendorId: "v1", showcase: true }),
      row("bench_booth_deleted", { label: "Desk" }),
    );
    const [about, other] = (await latestActivity(5, people))!;
    expect(about).toMatchObject({
      target: "v1@example.test",
      targetHref: "/admin/vendors/v1",
    });
    expect(other.targetHref).toBeUndefined();
  });

  it("links the vendor who did something themselves, never a device", async () => {
    read(
      row("printer_paired", {}, { admin_id: "v2" }),
      row("cloudprnt_mac_mismatch", {}, { admin_id: "v3" }),
    );
    const [own, device] = (await latestActivity(5, people))!;
    expect(own).toMatchObject({
      target: "v2@example.test",
      targetHref: "/admin/vendors/v2",
    });
    expect(device.target).toBeNull();
    expect(device.targetHref).toBeUndefined();
  });

  it("links no staff member who is not a vendor, as on their bench booth", async () => {
    read(
      row("virtual_printer_started", { vendorId: "staff-1" }),
      row("printer_paired", {}),
    );
    const [bench, paired] = (await latestActivity(5, people))!;
    expect(bench.target).toBe("staff-1@example.test");
    expect(bench.targetHref).toBeUndefined();
    expect(paired.targetHref).toBeUndefined();
  });

  it("is null, never an empty list, when the read fails", async () => {
    results.push({ data: null, count: null, error: { message: "boom" } });
    expect(await latestActivity(5, people)).toBeNull();
    createServiceClient.mockRejectedValue(new Error("no key"));
    expect(await latestActivity(5, people)).toBeNull();
  });
});
