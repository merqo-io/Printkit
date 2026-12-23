import { describe, it, expect, vi, beforeEach } from "vitest";

type Query = { table: string; calls: unknown[][] };

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import { PRINTER_CATALOG } from "@/lib/printer-catalog";
import { getOverview } from "./overview";

const NOW = new Date("2026-12-23T12:00:00Z");
let queries: Query[] = [];

function client(answer: (query: Query) => unknown) {
  return {
    from: (table: string) => {
      const query: Query = { table, calls: [] };
      queries.push(query);
      const builder: object = new Proxy(
        {},
        {
          get: (_target, method: string) =>
            method === "then"
              ? (ok: (v: unknown) => void, fail: (e: unknown) => void) =>
                  Promise.resolve()
                    .then(() => answer(query))
                    .then(ok, fail)
              : (...args: unknown[]) => {
                  query.calls.push([method, ...args]);
                  return builder;
                },
        },
      );
      return builder;
    },
  };
}

const printer = (last_seen_at: string | null) => ({
  id: "p",
  last_seen_at,
  catalog_id: "x",
});

beforeEach(() => {
  queries = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getOverview", () => {
  it("counts jobs without test prints and offline printers", async () => {
    createServiceClient.mockResolvedValue(
      client(({ table }) =>
        table === "printers"
          ? {
              data: [printer(NOW.toISOString()), printer(null)],
              error: null,
            }
          : { count: 4, error: null },
      ),
    );
    expect(await getOverview(NOW)).toEqual({
      failed: 4,
      stuck: 4,
      unrouted: 4,
      received: 4,
      printed: 4,
      printers: { offline: 1, total: 2 },
    });
    const jobs = queries.filter((q) => q.table === "print_jobs");
    expect(jobs).toHaveLength(5);
    for (const q of jobs) {
      expect(q.calls).toContainEqual(["neq", "source_kit", "printkit-test"]);
    }
  });

  it("counts only printers that report their status", async () => {
    createServiceClient.mockResolvedValue(
      client(() => ({ count: 0, data: [], error: null })),
    );
    await getOverview(NOW);
    const read = queries.find((q) => q.table === "printers")!;
    const [, column, operator, list] = read.calls.find(([m]) => m === "not")!;
    expect([column, operator]).toEqual(["catalog_id", "in"]);
    const excluded = String(list).slice(1, -1).split(",");
    const feie = PRINTER_CATALOG.filter((m) => m.connector === "vendor_cloud");
    expect(feie.length).toBeGreaterThan(0);
    expect(excluded.sort()).toEqual(
      [...feie.map((m) => m.id), "virtual"].sort(),
    );
  });

  it("reads printers page by page", async () => {
    createServiceClient.mockResolvedValue(
      client(({ table, calls }) => {
        if (table !== "printers") return { count: 0, error: null };
        const [, from] = calls.find(([m]) => m === "range")!;
        return {
          data: Array(from === 0 ? 1000 : 1).fill(printer(null)),
          error: null,
        };
      }),
    );
    expect((await getOverview(NOW)).printers).toEqual({
      offline: 1001,
      total: 1001,
    });
  });

  it("returns null, not zero, for each read that fails", async () => {
    createServiceClient.mockResolvedValue(
      client(({ table }) => {
        if (table === "printers") {
          return { data: null, error: { message: "boom" } };
        }
        throw new Error("network");
      }),
    );
    const failed = {
      failed: null,
      stuck: null,
      unrouted: null,
      received: null,
      printed: null,
      printers: null,
    };
    expect(await getOverview(NOW)).toEqual(failed);

    createServiceClient.mockResolvedValue(
      client(() => ({ count: null, data: null, error: { message: "boom" } })),
    );
    expect(await getOverview(NOW)).toEqual(failed);

    createServiceClient.mockRejectedValue(new Error("no key"));
    expect(await getOverview(NOW)).toEqual(failed);
  });
});
