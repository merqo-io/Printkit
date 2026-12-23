import { describe, it, expect, vi } from "vitest";
import type { ServiceClient } from "@/lib/ops-events";
import { readPrintJobs } from "./merqo-print-jobs";

type Result = {
  data?: unknown;
  count?: number | null;
  error: { message: string } | null;
};

function query(result: Result, calls: unknown[][]) {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "gte", "order", "limit", "in"]) {
    q[m] = (...args: unknown[]) => {
      calls.push([m, ...args]);
      return q;
    };
  }
  q.then = (resolve: (r: Result) => unknown) =>
    Promise.resolve(result).then(resolve);
  return q;
}

function client(o: {
  jobs?: Result;
  locations?: Result;
  printers?: Result;
  count?: (status: string) => Result;
}) {
  const calls: Record<string, unknown[][]> = {};
  const from = vi.fn((table: string) => {
    const c: unknown[][] = [];
    calls[table] = [...(calls[table] ?? []), c];
    const q = query({ error: null }, c);
    // Resolve lazily so head-count queries can pick by their status filter.
    q.then = (resolve: (r: Result) => unknown) => {
      let r: Result;
      const head = c.some((x) => x[0] === "select" && x[1] === "id");
      if (table === "print_locations")
        r = o.locations ?? { data: [], error: null };
      else if (table === "printers")
        r = o.printers ?? { data: [], error: null };
      else if (head) {
        const status = c.find((x) => x[0] === "eq" && x[1] === "status")![2];
        r = (o.count ?? (() => ({ count: 0, error: null })))(status as string);
      } else r = o.jobs ?? { data: [], error: null };
      return Promise.resolve(r).then(resolve);
    };
    return q;
  });
  return { supabase: { from } as unknown as ServiceClient, from, calls };
}

const users = [{ id: "v1", email: "a@b.sg" }];
const base = { users, limit: 100, nowMs: Date.parse("2026-12-10T12:00:00Z") };

const row = (over: Record<string, unknown>) => ({
  id: "j1",
  vendor_id: "v1",
  status: "failed",
  source_kit: "qkit",
  source_ref: "order-1",
  location_id: "l1",
  location_ref: "Booth 3",
  failure_reason: "paper_out",
  created_at: "2026-12-10T11:00:00Z",
  sent_at: "2026-12-10T11:01:00Z",
  printed_at: null,
  requeued_at: null,
  ...over,
});

describe("readPrintJobs", () => {
  it("joins location, printer and email, and nulls what is missing", async () => {
    const { supabase, from } = client({
      jobs: {
        data: [
          row({}),
          row({ id: "j2", vendor_id: "gone", location_id: null }),
          row({ id: "j3", location_id: "l9" }),
        ],
        error: null,
      },
      locations: { data: [{ id: "l1", label: "Main" }], error: null },
      printers: {
        data: [{ location_id: "l1", display_name: "B1" }],
        error: null,
      },
    });
    const res = await readPrintJobs(supabase, base);
    if (res.error !== null) throw new Error(res.error);
    expect(res.jobs[0]).toMatchObject({
      vendorEmail: "a@b.sg",
      locationLabel: "Main",
      printerName: "B1",
      locationRef: "Booth 3",
      failureReason: "paper_out",
      sentAt: "2026-12-10T11:01:00Z",
    });
    expect(res.jobs[1]).toMatchObject({
      vendorEmail: null,
      locationLabel: null,
      printerName: null,
    });
    expect(res.jobs[2]).toMatchObject({
      locationLabel: null,
      printerName: null,
    });
    expect(
      from.mock.calls.filter(([t]) => t === "print_locations"),
    ).toHaveLength(1);
    expect(from.mock.calls.filter(([t]) => t === "printers")).toHaveLength(1);
  });

  it("skips location lookups when no job has a location", async () => {
    const { supabase, from } = client({
      jobs: { data: [row({ location_id: null })], error: null },
    });
    await readPrintJobs(supabase, base);
    expect(from.mock.calls.some(([t]) => t === "printers")).toBe(false);
  });

  it("applies status and vendor filters to jobs and vendor to counts", async () => {
    const { supabase, calls } = client({});
    await readPrintJobs(supabase, {
      ...base,
      vendorId: "v1",
      status: "queued",
      limit: 5,
    });
    const [jobCalls, ...countCalls] = calls.print_jobs;
    expect(jobCalls).toContainEqual(["eq", "vendor_id", "v1"]);
    expect(jobCalls).toContainEqual(["eq", "status", "queued"]);
    expect(jobCalls).toContainEqual(["limit", 5]);
    expect(countCalls).toHaveLength(4);
    for (const c of countCalls)
      expect(c).toContainEqual(["eq", "vendor_id", "v1"]);
  });

  it("counts the last 24h per status regardless of the status filter", async () => {
    const { supabase, calls } = client({
      count: (s) => ({
        count: { queued: 1, sent: 2, printed: 3, failed: 4 }[s] ?? 0,
        error: null,
      }),
    });
    const res = await readPrintJobs(supabase, { ...base, status: "failed" });
    if (res.error !== null) throw new Error(res.error);
    expect(res.counts).toEqual({ queued: 1, sent: 2, printed: 3, failed: 4 });
    expect(calls.print_jobs[1]).toContainEqual([
      "gte",
      "created_at",
      "2026-12-09T12:00:00.000Z",
    ]);
  });

  it("returns the error when a read fails", async () => {
    const jobs = client({ jobs: { error: { message: "j" } } });
    expect(await readPrintJobs(jobs.supabase, base)).toEqual({ error: "j" });
    const counts = client({
      count: () => ({ error: { message: "c" } }),
    });
    expect(await readPrintJobs(counts.supabase, base)).toEqual({ error: "c" });
    const loc = client({
      jobs: { data: [row({})], error: null },
      locations: { error: { message: "l" } },
    });
    expect(await readPrintJobs(loc.supabase, base)).toEqual({ error: "l" });
    const pr = client({
      jobs: { data: [row({})], error: null },
      printers: { error: { message: "p" } },
    });
    expect(await readPrintJobs(pr.supabase, base)).toEqual({ error: "p" });
  });
});
