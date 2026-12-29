import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminVendorListState } from "@merqo/ui/admin";

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import {
  ago,
  booth,
  entitlement,
  job,
  NOW,
  printer,
  uuid,
  vendorDb,
} from "./vendor-fixtures.test-support";
import { listVendors, loadVendor } from "./vendors";

const ALL: AdminVendorListState = {
  q: "",
  status: null,
  page: 1,
  filters: {},
};
const A = uuid(1);
const B = uuid(2);
const C = uuid(3);

function use(...args: Parameters<typeof vendorDb>) {
  const db = vendorDb(...args);
  createServiceClient.mockResolvedValue(db.client);
  return db;
}
const list = async (over: Partial<AdminVendorListState> = {}) =>
  listVendors({ ...ALL, ...over }, NOW);
const ids = async () => (await list()).rows.map((row) => row.id);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("who is a vendor", () => {
  it("lists a booth owner, but not someone with bench rows only", async () => {
    const bench = booth(B, { source_kit: "printkit-bench" });
    use({
      print_locations: [booth(A), bench],
      printers: [printer(bench)],
      print_jobs: [
        job(B, {
          source_kit: "printkit-bench",
          status: "failed",
          location_id: bench.id,
        }),
        job(C, { source_kit: "printkit-test", status: "failed" }),
      ],
    });
    expect(await ids()).toEqual([A]);
    expect(await loadVendor(B, NOW)).toBeUndefined();
    expect(await loadVendor(C, NOW)).toBeUndefined();
  });

  it("lists a job that needs attention without any booth", async () => {
    use({
      print_jobs: [
        job(A, { status: "failed", created_at: ago(0.5) }),
        job(B, { status: "queued" }),
        job(C, { status: "printed" }),
      ],
    });
    expect((await ids()).sort()).toEqual([A, B]);
    expect(await loadVendor(B, NOW)).toMatchObject({
      status: "attention",
      attention: { failed: 0, stuck: 0, unrouted: 1 },
    });
    expect(await loadVendor(C, NOW)).toBeUndefined();
  });

  it("ignores a cancelled job and a failure older than a day", async () => {
    use({
      print_jobs: [
        job(A, { status: "failed", failure_reason: "cancelled" }),
        job(B, { status: "failed", created_at: ago(1.01) }),
      ],
    });
    expect(await ids()).toEqual([]);
  });

  it.each([
    ["paid with no end", {}, "paid"],
    ["paid and in date", { valid_until: ago(-1) }, "paid"],
    ["lapsed", { valid_until: ago(1) }, null],
    ["free", { tier: "free" }, null],
    [
      "inside an event pass",
      {
        tier: "free",
        event_pass_starts_at: ago(0),
        event_pass_ends_at: ago(-1),
      },
      "pass",
    ],
    [
      "after an event pass",
      {
        tier: "free",
        event_pass_starts_at: ago(2),
        event_pass_ends_at: ago(0),
      },
      null,
    ],
    [
      "before an event pass",
      {
        tier: "free",
        event_pass_starts_at: ago(-1),
        event_pass_ends_at: ago(-2),
      },
      null,
    ],
  ])("treats %s as label access only when it is", async (_name, over, plan) => {
    use({ vendor_entitlements: [entitlement(A, over)] });
    expect((await list()).rows.map((row) => row.plan.kind)).toEqual(
      plan ? [plan] : [],
    );
    expect((await loadVendor(A, NOW))?.plan.kind).toBe(plan ?? undefined);
  });
});

describe("listVendors", () => {
  it("counts booths, their printers and 14 days of real jobs", async () => {
    const own = booth(A);
    const bench = booth(A, {
      source_kit: "printkit-bench",
      created_at: ago(90),
    });
    use(
      {
        print_locations: [own, booth(A, { active: false }), bench],
        printers: [printer(own), printer(bench)],
        print_jobs: [
          job(A, { created_at: ago(14) }),
          job(A, { created_at: ago(14.01) }),
          job(A, { source_kit: "printkit-test" }),
          job(A, { source_kit: "printkit-bench" }),
        ],
      },
      { [A]: "a@example.test" },
    );
    expect((await list()).rows).toEqual([
      {
        id: A,
        name: "a@example.test",
        href: `/admin/vendors/${A}`,
        plan: { kind: "free" },
        booths: 2,
        printers: 1,
        recentJobs: 1,
        status: "healthy",
        reason: null,
      },
    ]);
  });

  it("orders by urgency then name, and searches and filters", async () => {
    const healthy = booth(A);
    const quiet = booth(B);
    use(
      {
        print_locations: [healthy, quiet, booth(C)],
        printers: [printer(healthy), printer(quiet)],
        print_jobs: [job(A)],
      },
      { [A]: "amy@example.test", [B]: "bo@example.test" },
    );
    const { rows } = await list();
    expect(rows.map((r) => [r.name, r.status])).toEqual([
      [C, "stuck"],
      ["bo@example.test", "quiet"],
      ["amy@example.test", "healthy"],
    ]);
    expect((await list({ q: "BO@" })).rows.map((r) => r.id)).toEqual([B]);
    expect((await list({ status: "healthy" })).rows.map((r) => r.id)).toEqual([
      A,
    ]);
    expect(await list({ q: "amy", status: "stuck" })).toEqual({
      rows: [],
      total: 0,
    });
  });

  it("breaks a tie by name and pages by 25", async () => {
    const owners = Array.from({ length: 30 }, (_, i) => uuid(i + 1));
    use(
      { print_locations: owners.map((id) => booth(id)) },
      Object.fromEntries(
        owners.map((id, i) => [
          id,
          `v${String(30 - i).padStart(2, "0")}@x.test`,
        ]),
      ),
    );
    const first = await list();
    expect(first.total).toBe(30);
    expect(first.rows).toHaveLength(25);
    expect(first.rows[0].name).toBe("v01@x.test");
    expect((await list({ page: 2 })).rows.map((r) => r.name)).toEqual(
      [26, 27, 28, 29, 30].map((n) => `v${n}@x.test`),
    );
  });

  it("reads every row past the 1000-row cap", async () => {
    const many = Array.from({ length: 1201 }, (_, i) => uuid(i + 1));
    const booths = many.map((id) => booth(id));
    use({
      print_locations: booths,
      printers: booths.map((at) => printer(at)),
      print_jobs: many.map((id) => job(id)),
      vendor_entitlements: many.map((id) => entitlement(id)),
    });
    const last = await list({ page: 49 });
    expect(last.total).toBe(1201);
    expect(last.rows).toEqual([
      expect.objectContaining({
        booths: 1,
        printers: 1,
        recentJobs: 1,
        plan: { kind: "paid" },
      }),
    ]);
  });

  it.each(["print_locations", "printers", "print_jobs", "vendor_entitlements"])(
    "fails whole when %s cannot be read",
    async (table) => {
      use(
        { print_locations: [booth(A)] },
        {},
        {
          [`${table}.select`]: { message: "boom" },
        },
      );
      await expect(list()).rejects.toThrow("boom");
    },
  );

  it("fails whole when the accounts cannot be listed", async () => {
    const db = use({ print_locations: [booth(A)] });
    db.client.auth.admin.listUsers = async () => ({
      data: { users: [] },
      error: { message: "no users" },
    });
    await expect(list()).rejects.toThrow("no users");
  });
});

describe("loadVendor", () => {
  it("reads nothing for an id that is not a UUID", async () => {
    expect(await loadVendor("x,id.neq.0", NOW)).toBeUndefined();
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it("is undefined for an unknown id", async () => {
    use({ print_locations: [booth(A)] });
    expect(await loadVendor(B, NOW)).toBeUndefined();
  });

  it("shows only the vendor's own booths and real jobs", async () => {
    const own = booth(A, { label: "Front", created_at: ago(20) });
    const later = booth(A, { label: "Back", created_at: ago(2) });
    const bench = booth(A, { source_kit: "printkit-bench" });
    const db = use(
      {
        print_locations: [later, own, bench, booth(B)],
        printers: [printer(own), printer(bench)],
        print_jobs: [
          job(A, { location_id: own.id, created_at: ago(3) }),
          job(A, { created_at: ago(20) }),
          job(A, { source_kit: "printkit-bench" }),
          job(A, { source_kit: "printkit-test" }),
          job(B),
        ],
      },
      { [A]: "a@example.test" },
    );
    const vendor = (await loadVendor(A, NOW))!;
    expect(vendor.name).toBe("a@example.test");
    expect(vendor.firstBoothAt).toBe(ago(20));
    expect(vendor.booths.map((b) => [b.label, b.printers.length])).toEqual([
      ["Front", 1],
      ["Back", 0],
    ]);
    expect(vendor.printerCount).toBe(1);
    expect(vendor.recentJobCount).toBe(1);
    expect(vendor.jobs.map((j) => j.booth)).toEqual(["Front", null]);
    // The stand-in returns whole rows, so this checks what was asked for.
    expect(db.selects.some((s) => s.startsWith("print_jobs:"))).toBe(true);
    expect(db.selects.join()).not.toMatch(/payload|device_ref|callback|\*/);
  });

  it("says why a vendor with no booth or no printer is stuck", async () => {
    use({
      print_locations: [booth(A)],
      vendor_entitlements: [entitlement(B)],
    });
    expect(await loadVendor(A, NOW)).toMatchObject({
      status: "stuck",
      reason: "No printer set up",
    });
    expect(await loadVendor(B, NOW)).toMatchObject({
      status: "stuck",
      reason: "No booth yet",
    });
  });

  it("lists the latest 15 jobs, newest first", async () => {
    use({
      print_locations: [booth(A)],
      print_jobs: Array.from({ length: 20 }, (_, i) =>
        job(A, { created_at: ago(i + 1) }),
      ),
    });
    const { jobs } = (await loadVendor(A, NOW))!;
    expect(jobs).toHaveLength(15);
    expect(jobs[0].created_at).toBe(ago(1));
    expect(jobs[14].created_at).toBe(ago(15));
  });

  it("counts each kind that needs attention", async () => {
    use({
      print_locations: [booth(A)],
      print_jobs: [
        job(A, { status: "failed", created_at: ago(0.1) }),
        job(A, { status: "sent", sent_at: ago(1), location_id: uuid(9) }),
        job(A, {
          status: "queued",
          location_id: uuid(9),
          created_at: ago(1),
        }),
        job(A, { status: "queued" }),
        job(B, { status: "queued" }),
      ],
    });
    expect((await loadVendor(A, NOW))!.attention).toEqual({
      failed: 1,
      stuck: 2,
      unrouted: 1,
    });
  });

  it.each([
    "print_locations",
    "printers",
    "print_jobs",
    "vendor_entitlements",
    "admin_audit",
  ])("throws, never undefined, when %s cannot be read", async (table) => {
    use(
      { print_locations: [booth(A)] },
      {},
      {
        [`${table}.select`]: { message: "boom" },
      },
    );
    await expect(loadVendor(A, NOW)).rejects.toThrow("boom");
  });
});

describe("why a vendor needs a look", () => {
  const rowFor = async (id: string) =>
    (await list()).rows.find((row) => row.id === id)?.reason;

  it("counts each kind of troubled job", async () => {
    use({
      print_locations: [booth(A)],
      print_jobs: [
        job(A, { status: "failed", created_at: ago(0.5) }),
        job(A, { status: "failed", created_at: ago(0.5) }),
        job(A, { status: "queued" }),
      ],
    });
    expect(await rowFor(A)).toBe(
      "2 jobs failed in the last 24 hours, 1 job waiting with no booth right now",
    );
  });

  it("uses the singular and plural, and says when", async () => {
    use({
      print_locations: [booth(A)],
      print_jobs: [
        job(A, { status: "failed", created_at: ago(0.5) }),
        job(A, {
          status: "sent",
          sent_at: ago(1),
          location_id: "booth",
        }),
        job(A, { status: "queued" }),
        job(A, { status: "queued" }),
      ],
    });
    expect(await rowFor(A)).toBe(
      "1 job failed in the last 24 hours, 1 job stuck waiting to print right now, 2 jobs waiting with no booth right now",
    );
  });

  it("says what a stuck or quiet vendor is missing", async () => {
    const quiet = booth(C);
    use({
      print_locations: [booth(B), quiet],
      printers: [printer(quiet)],
      vendor_entitlements: [entitlement(A)],
    });
    expect(await rowFor(A)).toBe("No booth yet");
    expect(await rowFor(B)).toBe("No printer set up");
    expect(await rowFor(C)).toBe("No print jobs in the last 14 days");
  });

  it("says nothing for a healthy vendor", async () => {
    const own = booth(A);
    use({
      print_locations: [own],
      printers: [printer(own)],
      print_jobs: [job(A)],
    });
    expect(await rowFor(A)).toBeNull();
  });
});
