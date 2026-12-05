import { describe, it, expect, beforeEach, vi } from "vitest";

const { listUsersMock, readMock } = vi.hoisted(() => ({
  listUsersMock: vi.fn(),
  readMock: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: vi.fn(async () => ({
    auth: { admin: { listUsers: listUsersMock } },
  })),
}));
vi.mock("@/lib/merqo-print-jobs", async (orig) => ({
  ...(await orig<typeof import("@/lib/merqo-print-jobs")>()),
  readPrintJobs: (...args: unknown[]) => readMock(...args),
}));

import { GET } from "./route";

const BASE = "http://localhost/api/merqo/print-jobs";
const get = (qs = "", auth: string | null = "Bearer test-secret") =>
  GET(new Request(BASE + qs, { headers: auth ? { Authorization: auth } : {} }));

describe("GET /api/merqo/print-jobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.MERQO_METRICS_SECRET = "test-secret";
    listUsersMock.mockResolvedValue({
      data: { users: [{ id: "u1", email: "vendor@business.sg" }] },
      error: null,
    });
    readMock.mockResolvedValue({
      error: null,
      jobs: [{ id: "j1" }],
      counts: { queued: 1, sent: 0, printed: 2, failed: 0 },
    });
  });

  it("401 without or with a wrong bearer", async () => {
    expect((await get("", null)).status).toBe(401);
    expect((await get("", "Bearer nope")).status).toBe(401);
    expect(listUsersMock).not.toHaveBeenCalled();
  });

  it.each([
    "?status=bogus",
    "?limit=0",
    "?limit=201",
    "?limit=abc",
    "?email=x",
  ])("400 for %s", async (qs) => {
    expect((await get(qs)).status).toBe(400);
  });

  it("404 for an unknown email", async () => {
    const res = await get("?email=nobody@business.sg");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("503 when the user listing fails", async () => {
    listUsersMock.mockResolvedValue({ data: null, error: { message: "x" } });
    const res = await get();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Upstream unavailable" });
  });

  it("503 when the job read fails", async () => {
    readMock.mockResolvedValue({ error: "boom" });
    expect((await get()).status).toBe(503);
  });

  it("returns jobs, counts and generatedAt with default limit", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.jobs).toEqual([{ id: "j1" }]);
    expect(body.counts).toEqual({ queued: 1, sent: 0, printed: 2, failed: 0 });
    expect(Number.isNaN(Date.parse(body.generatedAt))).toBe(false);
    expect(readMock.mock.calls[0][1]).toMatchObject({
      limit: 100,
      vendorId: undefined,
      status: undefined,
    });
  });

  it("passes status, limit and the resolved vendor id", async () => {
    await get("?status=failed&limit=7&email=Vendor@Business.sg");
    expect(readMock.mock.calls[0][1]).toMatchObject({
      status: "failed",
      limit: 7,
      vendorId: "u1",
    });
  });
});
