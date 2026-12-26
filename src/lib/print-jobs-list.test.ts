import { describe, it, expect, vi, afterEach } from "vitest";
import { createClient } from "@supabase/supabase-js";
import {
  listPrintJobs,
  countFailedJobs,
  countUnroutedJobs,
  hasPrintedJob,
} from "./print-jobs-list";

const { createServerClientMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: createServerClientMock,
}));

describe("listPrintJobs", () => {
  it("selects the vendor's own rows ordered newest-first, respecting the limit", async () => {
    const rows = [{ id: "job-2" }, { id: "job-1" }];
    const limitMock = vi.fn().mockResolvedValue({ data: rows, error: null });
    const orderMock = vi.fn().mockReturnValue({ limit: limitMock });
    const neqMock = vi.fn().mockReturnValue({ order: orderMock });
    const eqMock = vi.fn().mockReturnValue({ neq: neqMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
    const supabase = { from: () => ({ select: selectMock }) } as never;

    const result = await listPrintJobs(supabase, "vendor-1", 5);

    expect(selectMock).toHaveBeenCalledWith("*, print_locations(label)");
    expect(eqMock).toHaveBeenCalledWith("vendor_id", "vendor-1");
    expect(orderMock).toHaveBeenCalledWith("created_at", { ascending: false });
    expect(limitMock).toHaveBeenCalledWith(5);
    expect(result).toEqual(rows);
  });

  it("returns an empty array on a query error rather than throwing", async () => {
    const limitMock = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "boom" } });
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            neq: () => ({ order: () => ({ limit: limitMock }) }),
          }),
        }),
      }),
    } as never;

    const result = await listPrintJobs(supabase, "vendor-1");
    expect(result).toEqual([]);
  });
});

describe("countUnroutedJobs", () => {
  it("counts the vendor's queued jobs with no location assigned", async () => {
    const eqStatusMock = vi.fn().mockResolvedValue({ count: 3, error: null });
    const isMock = vi.fn().mockReturnValue({ eq: eqStatusMock });
    const eqVendorMock = vi.fn().mockReturnValue({ is: isMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqVendorMock });
    createServerClientMock.mockResolvedValue({
      from: () => ({ select: selectMock }),
    });

    const result = await countUnroutedJobs("vendor-1");

    expect(selectMock).toHaveBeenCalledWith("id", {
      count: "exact",
      head: true,
    });
    expect(eqVendorMock).toHaveBeenCalledWith("vendor_id", "vendor-1");
    expect(isMock).toHaveBeenCalledWith("location_id", null);
    expect(eqStatusMock).toHaveBeenCalledWith("status", "queued");
    expect(result).toBe(3);
  });

  it("returns 0 on a query error rather than throwing", async () => {
    createServerClientMock.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              eq: () =>
                Promise.resolve({ count: null, error: { message: "boom" } }),
            }),
          }),
        }),
      }),
    });

    const result = await countUnroutedJobs("vendor-1");
    expect(result).toBe(0);
  });
});

describe("hasPrintedJob", () => {
  function mockQuery(result: { data: unknown; error: unknown }) {
    const limitMock = vi.fn().mockResolvedValue(result);
    const neqMock = vi.fn().mockReturnValue({ limit: limitMock });
    const eqStatusMock = vi.fn().mockReturnValue({ neq: neqMock });
    const eqVendorMock = vi.fn().mockReturnValue({ eq: eqStatusMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqVendorMock });
    createServerClientMock.mockResolvedValue({
      from: () => ({ select: selectMock }),
    });
    return { selectMock, eqVendorMock, eqStatusMock, limitMock };
  }

  it("looks for one printed job owned by the vendor", async () => {
    const m = mockQuery({ data: [{ id: "j1" }], error: null });

    expect(await hasPrintedJob("vendor-1")).toBe(true);
    expect(m.selectMock).toHaveBeenCalledWith("id");
    expect(m.eqVendorMock).toHaveBeenCalledWith("vendor_id", "vendor-1");
    expect(m.eqStatusMock).toHaveBeenCalledWith("status", "printed");
    expect(m.limitMock).toHaveBeenCalledWith(1);
  });

  it("is false when no job has printed", async () => {
    mockQuery({ data: [], error: null });
    expect(await hasPrintedJob("vendor-1")).toBe(false);
  });

  it("is false on a query error rather than throwing", async () => {
    mockQuery({ data: null, error: { message: "boom" } });
    expect(await hasPrintedJob("vendor-1")).toBe(false);
  });
});

describe("countFailedJobs", () => {
  afterEach(() => vi.useRealTimers());

  // The real query builder, so the assertions see what PostgREST would get.
  function capture(response: () => Response) {
    const requests: { method?: string; url: URL }[] = [];
    createServerClientMock.mockResolvedValue(
      createClient("http://supabase.test", "anon-key", {
        db: { schema: "printkit" },
        global: {
          fetch: async (input, init) => {
            requests.push({
              method: init?.method,
              url: new URL(String(input)),
            });
            return response();
          },
        },
      }),
    );
    return requests;
  }
  const counted = (count: number) => () =>
    new Response(null, { headers: { "content-range": `*/${count}` } });

  it("counts the vendor's failed labels of the last 24 hours", async () => {
    vi.useFakeTimers({ now: new Date("2026-10-10T12:00:00Z") });
    const requests = capture(counted(4));

    expect(await countFailedJobs("vendor-1")).toBe(4);

    expect(requests).toHaveLength(1);
    const [{ method, url }] = requests;
    expect(method).toBe("HEAD");
    expect(url.searchParams.get("vendor_id")).toBe("eq.vendor-1");
    expect(url.searchParams.get("status")).toBe("eq.failed");
    expect(url.searchParams.getAll("source_kit")).toEqual([
      "neq.printkit-test",
      "neq.printkit-bench",
    ]);
    // Separate `or` parameters are ANDed: keeps rows with no reason, and
    // takes either time column inside the window.
    expect(url.searchParams.getAll("or")).toEqual([
      "(failure_reason.is.null,failure_reason.neq.cancelled)",
      "(created_at.gte.2026-10-09T12:00:00.000Z,requeued_at.gte.2026-10-09T12:00:00.000Z)",
    ]);
  });

  it("returns 0 on a query error rather than throwing", async () => {
    capture(() => new Response(null, { status: 500 }));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});

    expect(await countFailedJobs("vendor-1")).toBe(0);
  });
});
