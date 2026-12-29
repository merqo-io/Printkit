import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { z } from "zod";

const { fromMock, listUsersMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  listUsersMock: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: vi.fn(async () => ({
    from: fromMock,
    auth: { admin: { listUsers: listUsersMock } },
  })),
}));

import { GET } from "./route";

// Local copy of merqo's vendor-metrics wire contract.
const contract = z.object({
  product: z.literal("printkit"),
  generated_at: z.string().datetime(),
  metrics: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        value: z.string(),
        hint: z.string().optional(),
      }),
    )
    .max(8),
});

type Row = Record<string, string | null>;
let tables: Record<string, Row[]>;
let failingRead: number | null;
let reads: number;

// In-memory stand-in that applies the route's filters, so a dropped vendor,
// status or date filter changes the counts.
function fakeTable(name: string) {
  let rows = tables[name];
  if (!rows) throw new Error(`unexpected table ${name}`);
  let head = false;
  const error = () => (failingRead === reads++ ? { message: "db down" } : null);
  const q = {
    select: (_columns: string, options?: { head?: boolean }) => {
      head = options?.head ?? false;
      return q;
    },
    eq: (column: string, value: string) => {
      rows = rows.filter((r) => r[column] === value);
      return q;
    },
    // A dotted column filters the inner-joined booth, which this stand-in keeps flat.
    neq: (column: string, value: string) => {
      const key = column.split(".").pop()!;
      rows = rows.filter((r) => r[key] !== value);
      return q;
    },
    gte: (column: string, value: string) => {
      rows = rows.filter(
        (r) =>
          r[column] !== null && Date.parse(r[column]!) >= Date.parse(value),
      );
      return q;
    },
    limit: (n: number) => {
      rows = rows.slice(0, n);
      return q;
    },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: error() }),
    then: (resolve: (value: unknown) => unknown) =>
      resolve({
        data: head ? null : rows,
        count: rows.length,
        error: error(),
      }),
  };
  return q;
}

const EMAIL = "stall@example.com";
// 09:00 on 23 December in Singapore, so the window opens at 16:00Z on the 16th.
const NOW = "2026-12-23T01:00:00.000Z";
const WINDOW_START = "2026-12-16T16:00:00.000Z";
const BEFORE_WINDOW = "2026-12-16T15:59:59.999Z";

function job(
  status: string,
  at: string,
  extra: { vendor_id?: string; printed_at?: string | null } = {},
): Row {
  return {
    id: crypto.randomUUID(),
    vendor_id: "v1",
    status,
    created_at: at,
    printed_at: status === "printed" ? at : null,
    ...extra,
  };
}

function request(email: string | null = EMAIL, auth?: string | null) {
  const url = new URL("http://localhost/api/merqo/vendor-metrics");
  if (email !== null) url.searchParams.set("email", email);
  const header = auth === undefined ? "Bearer metrics-secret" : auth;
  return new Request(url, {
    headers: header === null ? {} : { authorization: header },
  });
}

async function metricValues() {
  const res = await GET(request());
  expect(res.status).toBe(200);
  const body = contract.parse(await res.json());
  return Object.fromEntries(body.metrics.map((m) => [m.key, m.value]));
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW) });
  vi.stubEnv("MERQO_METRICS_SECRET", "metrics-secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
  tables = { printers: [], print_jobs: [] };
  failingRead = null;
  reads = 0;
  fromMock.mockReset().mockImplementation(fakeTable);
  listUsersMock.mockReset().mockResolvedValue({
    data: { users: [{ id: "v1", email: "Stall@Example.com" }] },
    error: null,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/merqo/vendor-metrics", () => {
  it.each([
    ["no auth header", null],
    ["a wrong secret", "Bearer nope"],
  ])("401s with %s before any database access", async (_name, auth) => {
    const res = await GET(request(EMAIL, auth));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expect(listUsersMock).not.toHaveBeenCalled();
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("401s when MERQO_METRICS_SECRET is unset", async () => {
    vi.stubEnv("MERQO_METRICS_SECRET", undefined);
    expect((await GET(request())).status).toBe(401);
  });

  it.each([null, "", "not-an-email"])("400s for email %j", async (email) => {
    const res = await GET(request(email));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "email required" });
  });

  it("404s when no user has that email", async () => {
    const res = await GET(request("other@example.com"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("503s when the user listing fails", async () => {
    listUsersMock.mockResolvedValue({
      data: null,
      error: { message: "auth down" },
    });
    const res = await GET(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Upstream unavailable" });
  });

  it.each([0, 1, 2, 3])("503s when stats read %i fails", async (read) => {
    failingRead = read;
    expect((await GET(request())).status).toBe(503);
  });

  it("returns the three metrics in order, headline first", async () => {
    tables.printers = [{ id: "p1", vendor_id: "v1" }];
    tables.print_jobs = [job("printed", NOW), job("failed", NOW)];
    const body = contract.parse(await (await GET(request())).json());
    expect(body.generated_at).toBe(NOW);
    expect(body.metrics).toEqual([
      {
        key: "labels_printed_7d",
        label: "Labels printed (7d)",
        value: "1",
        hint: "Today and the 6 days before, Singapore time",
      },
      { key: "failed_jobs_7d", label: "Failed print jobs (7d)", value: "1" },
      { key: "printers", label: "Printers set up", value: "1" },
    ]);
  });

  it("returns an empty list for a vendor with no printer or job", async () => {
    expect(await metricValues()).toEqual({});
  });

  it("returns zeros for a set-up vendor with no recent activity", async () => {
    tables.printers = [{ id: "p1", vendor_id: "v1" }];
    tables.print_jobs = [job("printed", "2026-11-01T00:00:00Z")];
    expect(await metricValues()).toEqual({
      labels_printed_7d: "0",
      failed_jobs_7d: "0",
      printers: "1",
    });
  });

  it("counts from Singapore midnight, by print time for printed labels", async () => {
    tables.print_jobs = [
      job("printed", WINDOW_START),
      job("printed", BEFORE_WINDOW),
      job("printed", BEFORE_WINDOW, { printed_at: NOW }),
      job("failed", WINDOW_START),
      job("failed", BEFORE_WINDOW),
      job("queued", NOW),
      job("sent", NOW),
    ];
    expect(await metricValues()).toEqual({
      labels_printed_7d: "2",
      failed_jobs_7d: "1",
      printers: "0",
    });
  });

  it("never counts another vendor's rows", async () => {
    tables.printers = [{ id: "p2", vendor_id: "v2" }];
    tables.print_jobs = [
      job("printed", NOW, { vendor_id: "v2" }),
      job("failed", NOW, { vendor_id: "v2" }),
    ];
    expect(await metricValues()).toEqual({});

    tables.printers.push({ id: "p1", vendor_id: "v1" });
    expect(await metricValues()).toEqual({
      labels_printed_7d: "0",
      failed_jobs_7d: "0",
      printers: "1",
    });
  });

  // History is open to every vendor, so a plan lookup must not gate the figures.
  it("gives a vendor without label access every metric", async () => {
    tables.printers = [{ id: "p1", vendor_id: "v1" }];
    expect(Object.keys(await metricValues())).toHaveLength(3);
    expect(fromMock).not.toHaveBeenCalledWith("vendor_entitlements");
  });
});
