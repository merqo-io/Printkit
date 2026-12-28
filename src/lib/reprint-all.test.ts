import { describe, it, expect, vi, beforeEach } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import { REPRINT_ALL_LIMIT, selectReprintable } from "./reprint-all";

type Row = {
  id: string;
  created_at: string;
  location_id: string | null;
  failure_reason: string | null;
};

const row = (n: number, extra: Partial<Row> = {}): Row => ({
  id: `job-${String(n).padStart(5, "0")}`,
  created_at: `2026-12-29T00:00:00.${String(n).padStart(6, "0")}+00:00`,
  location_id: "loc-1",
  failure_reason: "expired",
  ...extra,
});

let pages: Row[][];
let jobsStatus: number;
let boothsStatus: number;
let urls: URL[];
const nextPage = () => pages.shift() ?? [];

// A real client over a fake fetch, so the filters are asserted as PostgREST
// receives them.
const client = createClient<Database, "printkit">("http://db.test", "key", {
  db: { schema: "printkit" },
  global: {
    fetch: async (input) => {
      const url = new URL(String(input));
      urls.push(url);
      const booths = url.pathname.endsWith("print_locations");
      const status = booths ? boothsStatus : jobsStatus;
      let body: unknown = { message: "boom" };
      if (status === 200) {
        body = booths ? [{ id: "loc-1" }, { id: "loc-2" }] : nextPage();
      }
      return new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    },
  },
});

const jobUrls = () => urls.filter((u) => u.pathname.endsWith("print_jobs"));
const select = () => selectReprintable(client, "vendor-1");

beforeEach(() => {
  pages = [];
  jobsStatus = 200;
  boothsStatus = 200;
  urls = [];
  vi.useRealTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("selectReprintable", () => {
  it("reads this vendor's recent, printable failed labels in order", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T12:00:00.000Z"));
    await select();

    const params = jobUrls()[0].searchParams;
    expect(params.get("vendor_id")).toBe("eq.vendor-1");
    expect(params.get("status")).toBe("eq.failed");
    expect(params.getAll("source_kit")).toHaveLength(2);
    expect(params.getAll("or")).toEqual([
      "(failure_reason.is.null,failure_reason.neq.cancelled)",
      "(created_at.gte.2026-12-28T12:00:00.000Z,requeued_at.gte.2026-12-28T12:00:00.000Z)",
    ]);
    expect(params.get("payload")).toBe("neq.{}");
    expect(params.get("order")).toBe("created_at.asc,id.asc");
    expect(params.get("select")).not.toContain("payload");

    const booths = urls.find((u) => u.pathname.endsWith("print_locations"))!;
    expect(booths.searchParams.get("vendor_id")).toBe("eq.vendor-1");
    expect(booths.searchParams.get("active")).toBe("eq.true");
  });

  it("leaves out labels without an active booth and counts them", async () => {
    pages = [
      [
        row(1, { location_id: null }),
        row(2, { location_id: "loc-gone" }),
        row(3, { location_id: "loc-2", failure_reason: null }),
        row(4),
      ],
    ];
    expect(await select()).toEqual({
      ids: [row(3).id, row(4).id],
      remaining: 0,
      needBooth: 2,
      mayHavePrinted: false,
      locationIds: ["loc-2", "loc-1"],
    });
  });

  it.each(["driver_error", "device_reported_error"])(
    "flags a possible duplicate for %s",
    async (failure_reason) => {
      pages = [[row(1, { failure_reason })]];
      expect((await select())!.mayHavePrinted).toBe(true);
    },
  );

  it("reads past a server row cap, and caps only eligible labels", async () => {
    const unrouted = [row(1, { location_id: null })];
    const eligible = Array.from({ length: REPRINT_ALL_LIMIT + 7 }, (_, i) =>
      row(i + 2),
    );
    pages = [unrouted, eligible.slice(0, 60), eligible.slice(60)];
    const selection = (await select())!;

    expect(selection.ids).toEqual(
      eligible.slice(0, REPRINT_ALL_LIMIT).map((r) => r.id),
    );
    expect(selection.remaining).toBe(7);
    expect(selection.needBooth).toBe(1);
    expect(jobUrls()).toHaveLength(4);
    expect(jobUrls()[1].searchParams.getAll("or")[2]).toBe(
      `(created_at.gt.${unrouted[0].created_at},and(created_at.eq.${unrouted[0].created_at},id.gt.${unrouted[0].id}))`,
    );
  });

  it("gives up when a page repeats", async () => {
    pages = [[row(1)], [row(1)]];
    expect(await select()).toBeNull();
  });

  it("returns null when the label read fails", async () => {
    jobsStatus = 400;
    expect(await select()).toBeNull();
  });

  it("returns null when the booth read fails", async () => {
    boothsStatus = 400;
    expect(await select()).toBeNull();
  });
});
