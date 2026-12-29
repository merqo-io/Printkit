import { beforeEach, describe, expect, it, vi } from "vitest";

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import { PRINTER_CATALOG } from "@/lib/printer-catalog";
import { getOverview } from "./overview";
import { listVendors } from "./vendors";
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

const A = uuid(1);
const B = uuid(2);
const C = uuid(3);
const D = uuid(4);
const EMAILS = {
  [A]: "a@example.test",
  [B]: "b@example.test",
  [C]: "c@example.test",
  [D]: "d@example.test",
};

function use(...args: Parameters<typeof vendorDb>) {
  const db = vendorDb(...args);
  createServiceClient.mockResolvedValue(db.client);
  return db;
}

const failedJob = (vendor: string) =>
  job(vendor, { status: "failed", created_at: ago(0.5) });

const UNREAD = {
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getOverview", () => {
  it("counts jobs without test prints or bench jobs, by time window", async () => {
    use(
      {
        print_jobs: [
          failedJob(A),
          job(A, {
            status: "failed",
            created_at: ago(0.5),
            source_kit: "printkit-test",
          }),
          job(A, {
            status: "failed",
            created_at: ago(0.5),
            source_kit: "printkit-bench",
          }),
          job(B, { status: "queued", created_at: ago(0.1) }),
          job(B, { printed_at: ago(0.5), created_at: ago(0.5) }),
          job(B, { printed_at: ago(3), created_at: ago(3) }),
        ],
      },
      EMAILS,
    );
    expect(await getOverview(NOW)).toMatchObject({
      failed: 1,
      stuck: 0,
      unrouted: 1,
      received: 3,
      printed: 1,
    });
  });

  it("names the vendors behind each problem, most jobs first, three at most", async () => {
    use(
      {
        print_jobs: [
          failedJob(D),
          failedJob(B),
          failedJob(B),
          failedJob(C),
          failedJob(A),
        ],
      },
      EMAILS,
    );
    const { shops } = await getOverview(NOW);
    expect(shops.failed).toEqual({
      count: 4,
      names: ["b@example.test", "a@example.test", "c@example.test"],
    });
    expect(shops.stuck).toEqual({ count: 0, names: [] });
  });

  it("falls back to the id of a vendor with no email", async () => {
    use({ print_jobs: [failedJob(A)] }, {});
    expect((await getOverview(NOW)).shops.failed).toEqual({
      count: 1,
      names: [A],
    });
  });

  it("keeps the counts and says the names are unread when users cannot be listed", async () => {
    const db = use({ print_jobs: [failedJob(A)] }, EMAILS);
    db.client.auth.admin.listUsers = async () => ({
      data: { users: [] },
      error: { message: "boom" },
    });
    const overview = await getOverview(NOW);
    expect(overview.failed).toBe(1);
    expect(overview.shops.failed).toEqual({ count: 1, names: null });
    expect(overview.vendors?.total).toBe(1);
  });

  it("totals the vendors by plan and by the statuses it can count", async () => {
    const own = booth(B);
    use(
      {
        print_locations: [booth(A), own],
        printers: [printer(own)],
        print_jobs: [failedJob(A), job(B)],
        vendor_entitlements: [entitlement(C)],
      },
      EMAILS,
    );
    expect((await getOverview(NOW)).vendors).toEqual({
      total: 3,
      plans: { paid: 1, pass: 0, free: 2 },
      statuses: { attention: 1, stuck: 1 },
    });
  });

  it("counts what the filtered vendor list then shows", async () => {
    const [ready, idle, bare] = [booth(B), booth(C), booth(D)];
    use(
      {
        print_locations: [booth(A), ready, idle, bare],
        printers: [printer(ready), printer(idle)],
        print_jobs: [failedJob(A), job(B)],
      },
      EMAILS,
    );
    const { vendors } = await getOverview(NOW);
    const listed = async (status: "attention" | "stuck" | null) =>
      (await listVendors({ q: "", status, page: 1, filters: {} }, NOW)).total;
    expect(vendors?.total).toBe(await listed(null));
    expect(vendors?.statuses).toEqual({
      attention: await listed("attention"),
      stuck: await listed("stuck"),
    });
  });

  it("names stuck vendors by email with why, three at most", async () => {
    const own = booth(B);
    use(
      {
        print_locations: [booth(A), own, booth(C)],
        printers: [printer(own)],
        // A failed job outranks having no booth, so D is not also stuck.
        print_jobs: [failedJob(D)],
        vendor_entitlements: [entitlement(D)],
      },
      EMAILS,
    );
    expect((await getOverview(NOW)).stuckVendors).toEqual({
      count: 2,
      named: [
        { name: "a@example.test", reason: "No printer set up" },
        { name: "c@example.test", reason: "No printer set up" },
      ],
    });
  });

  it("counts every stuck vendor but names three, and falls back to the id", async () => {
    use({ vendor_entitlements: [A, B, C, D].map((id) => entitlement(id)) }, {});
    const { stuckVendors } = await getOverview(NOW);
    expect(stuckVendors?.count).toBe(4);
    expect(stuckVendors?.named).toEqual(
      [A, B, C].map((id) => ({ name: id, reason: "No booth yet" })),
    );
  });

  it("counts stuck vendors but leaves them unnamed when users cannot be listed", async () => {
    const db = use({ print_locations: [booth(A)] }, EMAILS);
    db.client.auth.admin.listUsers = async () => ({
      data: { users: [] },
      error: { message: "boom" },
    });
    expect((await getOverview(NOW)).stuckVendors).toEqual({
      count: 1,
      named: null,
    });
  });

  it("leaves stuck vendors unread when one of their reads fails", async () => {
    use({ print_locations: [booth(A)] }, EMAILS, {
      "printers.select": { message: "boom" },
    });
    expect((await getOverview(NOW)).stuckVendors).toBeNull();
  });

  it("does not read two weeks of jobs", async () => {
    const db = use({ print_locations: [booth(A)] }, EMAILS);
    await getOverview(NOW);
    // Three problem reads and the two 24 hour head counts.
    expect(
      db.log.filter((entry) => entry === "print_jobs.select"),
    ).toHaveLength(5);
  });

  it("hands on the users and who counts as a vendor", async () => {
    use(
      {
        print_locations: [booth(A), booth(D, { source_kit: "printkit-bench" })],
        print_jobs: [failedJob(B)],
        vendor_entitlements: [entitlement(C), entitlement(D, { tier: "free" })],
      },
      EMAILS,
    );
    const { people } = await getOverview(NOW);
    expect([...people.vendorIds].sort()).toEqual([A, B, C]);
    expect(people.emails?.get(D)).toBe("d@example.test");
  });

  it("still knows the vendors it could read when one read fails", async () => {
    use({ print_jobs: [failedJob(A)] }, EMAILS, {
      "print_locations.select": { message: "boom" },
    });
    expect([...(await getOverview(NOW)).people.vendorIds]).toEqual([A]);
  });

  it("counts only printers that report their status, outside bench booths", async () => {
    const own = booth(A);
    const bench = booth(A, { source_kit: "printkit-bench" });
    const feie = PRINTER_CATALOG.filter((m) => m.connector === "vendor_cloud");
    expect(feie.length).toBeGreaterThan(0);
    use({
      print_locations: [own, bench],
      printers: [
        printer(own, { last_seen_at: NOW.toISOString() }),
        printer(own),
        printer(own, { catalog_id: "virtual" }),
        ...feie.map((m) => printer(own, { catalog_id: m.id })),
        printer(bench, { print_locations: { source_kit: "printkit-bench" } }),
      ],
    });
    expect((await getOverview(NOW)).printers).toEqual({ offline: 1, total: 2 });
  });

  it("reads printers page by page", async () => {
    const own = booth(A);
    use({
      print_locations: [own],
      printers: Array.from({ length: 1001 }, () => printer(own)),
    });
    expect((await getOverview(NOW)).printers).toEqual({
      offline: 1001,
      total: 1001,
    });
  });

  it("reads each vendor table once", async () => {
    const db = use({ print_locations: [booth(A)] }, EMAILS);
    await getOverview(NOW);
    for (const table of ["print_locations", "printers"]) {
      expect(
        db.log.filter((entry) => entry === `${table}.select`),
      ).toHaveLength(1);
    }
  });

  it("returns null, not zero, for each figure whose read fails", async () => {
    const failure = { message: "boom" };
    use(
      {},
      {},
      {
        "print_jobs.select": failure,
        "printers.select": failure,
        "print_locations.select": failure,
        "vendor_entitlements.select": failure,
      },
    );
    // The users are still read, so only they are not null.
    expect(await getOverview(NOW)).toEqual({
      ...UNREAD,
      people: { emails: new Map(), vendorIds: new Set() },
    });

    createServiceClient.mockRejectedValue(new Error("no key"));
    expect(await getOverview(NOW)).toEqual(UNREAD);
  });

  it("keeps the job figures when only the vendor tables fail", async () => {
    use({ print_jobs: [failedJob(A)] }, EMAILS, {
      "print_locations.select": { message: "boom" },
    });
    expect(await getOverview(NOW)).toMatchObject({
      failed: 1,
      vendors: null,
      printers: { offline: 0, total: 0 },
    });
  });
});
