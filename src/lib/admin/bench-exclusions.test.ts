import { describe, it, expect, vi, beforeEach } from "vitest";

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient,
  createServerClient: createServiceClient,
}));

import { GET } from "@/app/api/merqo/vendor-activity/route";
import { GET as metricsGET } from "@/app/api/merqo/vendor-metrics/route";
import { listPrintHistoryPage } from "@/lib/print-history";
import { hasPrintedJob, listPrintJobs } from "@/lib/print-jobs-list";
import { readPrintJobs } from "@/lib/merqo-print-jobs";
import { summarizeIncidents, type ServiceClient } from "@/lib/ops-events";
import { listActiveLocations } from "@/lib/print-locations";
import { fakeDb, type Row } from "./fake-db.test-support";
import { getOverview } from "./overview";

const NOW = new Date("2026-12-23T12:00:00Z");
const BEFORE = "2026-12-23T10:00:00Z";

// History cursors only accept UUID ids.
let ids = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`;

const job = (source_kit: string, status: string): Row => ({
  id: uuid(),
  vendor_id: "v1",
  source_kit,
  status,
  location_id: null,
  failure_reason: null,
  requeued_at: null,
  created_at: BEFORE,
  sent_at: BEFORE,
  printed_at: BEFORE,
});

// Bench jobs are the newest, so a "latest job" read would pick one up.
const jobs = (kit: string) =>
  ["queued", "sent", "printed", "failed"].map((status) => ({
    ...job(kit, status),
    ...(kit === "printkit-bench" && { created_at: "2026-12-23T11:00:00Z" }),
  }));

const place = (id: string, source_kit: string): Row => ({
  id,
  vendor_id: "v1",
  source_kit,
  source_ref: id,
  label: id,
  active: true,
});

const printer = (source_kit: string): Row => ({
  id: source_kit,
  vendor_id: "v1",
  location_id: source_kit,
  catalog_id: "x",
  last_seen_at: null,
  print_locations: { source_kit },
});

function setUp(kits: string[]) {
  ids = 0;
  const db = fakeDb({
    print_jobs: kits.flatMap(jobs),
    print_locations: kits.map((kit) => place(`booth-${kit}`, kit)),
    printers: kits.map(printer),
    ops_events: [],
  });
  const client = {
    ...db.client,
    auth: {
      admin: {
        listUsers: async () => ({
          data: { users: [{ id: "v1", email: "a@b.sg" }] },
          error: null,
        }),
      },
    },
  };
  createServiceClient.mockResolvedValue(client);
  return client as unknown as ServiceClient;
}

// What each reader returns with a bench booth's rows present must match what it
// returns without them.
async function same<T>(read: (client: ServiceClient) => Promise<T>) {
  const without = await read(setUp(["qkit"]));
  const withBench = await read(setUp(["qkit", "printkit-bench"]));
  expect(withBench).toEqual(without);
  return without;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  process.env.MERQO_METRICS_SECRET = "test-secret";
  return () => vi.useRealTimers();
});

describe("bench rows are left out of", () => {
  it("a vendor's active booths", async () => {
    expect(await same(() => listActiveLocations("v1"))).toHaveLength(1);
  });

  it("the admin overview's job and printer figures", async () => {
    const overview = await same(() => getOverview(NOW));
    expect(overview.received).toBe(4);
    expect(overview.printers?.total).toBe(1);
  });

  it("the hub's print job list and counts", async () => {
    const result = await same((client) =>
      readPrintJobs(client, { users: [], limit: 100, nowMs: NOW.getTime() }),
    );
    expect(result).toMatchObject({
      counts: { queued: 1, sent: 1, printed: 1, failed: 1 },
    });
  });

  it("the stuck jobs", async () => {
    const { recent } = await same((client) =>
      summarizeIncidents(client, "v1", 72, NOW.getTime()),
    );
    expect(recent).toHaveLength(2);
  });

  it("the hub's vendor activity", async () => {
    const body = await same(async () => {
      const res = await GET(
        new Request("http://localhost/api/merqo/vendor-activity?email=a@b.sg", {
          headers: { Authorization: "Bearer test-secret" },
        }),
      );
      return res.json();
    });
    expect(body.metrics).toContainEqual({ label: "Printers", value: "1" });
  });

  it("the vendor's own job lists", async () => {
    const lists = await same(async (client) => ({
      recent: await listPrintJobs(client as never, "v1"),
      history: (await listPrintHistoryPage(client as never, "v1")).jobs,
    }));
    expect(lists.recent).toHaveLength(4);
    expect(lists.history).toHaveLength(4);
  });

  it("the vendor's first-print check", async () => {
    setUp(["printkit-bench"]);
    expect(await hasPrintedJob("v1")).toBe(false);
  });

  it("the hub's vendor metrics", async () => {
    const metrics = async () => {
      const res = await metricsGET(
        new Request("http://localhost/api/merqo/vendor-metrics?email=a@b.sg", {
          headers: { Authorization: "Bearer test-secret" },
        }),
      );
      return res.json();
    };
    await same(metrics);
    setUp(["qkit"]);
    const real = await metrics();
    setUp([]);
    const none = await metrics();
    setUp(["printkit-bench"]);
    expect(await metrics()).toEqual(none);
    expect(none).not.toEqual(real);
  });
});
