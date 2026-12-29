import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

type Query = { table: string; calls: unknown[][] };
const queries: Query[] = [];
let results: Record<string, unknown> = {};

function builder(table: string) {
  const query: Query = { table, calls: [] };
  queries.push(query);
  const chain: object = new Proxy(
    {},
    {
      get: (_target, method: string) =>
        method === "then"
          ? (resolve: (value: unknown) => void) => resolve(results[table])
          : (...args: unknown[]) => {
              query.calls.push([method, ...args]);
              return chain;
            },
    },
  );
  return chain;
}

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => Promise.resolve({ from: builder }),
}));

// An in-memory stand-in for the shared limiter: one window per key.
const hits = new Map<string, number>();
const rateLimitMock = vi.fn(
  async (key: string, limit: number, _window: number) => {
    const used = (hits.get(key) ?? 0) + 1;
    hits.set(key, used);
    return used <= limit;
  },
);
vi.mock("@/lib/rate-limit", () => ({
  rateLimitStrict: (_supabase: unknown, k: string, l: number, w: number) =>
    rateLimitMock(k, l, w),
}));

vi.mock("@merqo/ui/kit-api", () => ({
  merqoBaseUrl: () => "https://merqo.test",
}));

import { alertOperatorOfPrintFailure } from "./operator-alert";

const fetchMock = vi.fn();
const VENDOR = "11111111-1111-4111-8111-111111111111";
const alert = (reason: string | undefined = "printer_offline") =>
  alertOperatorOfPrintFailure(VENDOR, reason);
const sentBody = () => JSON.parse(fetchMock.mock.calls[0]![1].body as string);

beforeEach(() => {
  queries.length = 0;
  hits.clear();
  rateLimitMock.mockClear();
  results = {
    ops_events: {
      data: [{ ref: "job-1" }, { ref: "job-2" }, { ref: "job-1" }],
      error: null,
    },
    print_jobs: { count: 2, error: null },
  };
  fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("MERQO_CUSTOMER_SECRET", "test-secret");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("alertOperatorOfPrintFailure", () => {
  it("posts exactly the five fields with the bearer secret", async () => {
    await alert();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://merqo.test/api/merqo/notify-founder");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer test-secret");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(sentBody()).toStrictEqual({
      kind: "print_failure",
      kit_slug: "printkit",
      vendor_id: VENDOR,
      count: 2,
      reason: "printer_offline",
    });
  });

  it("sends once per vendor window", async () => {
    await alert();
    await alert();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(rateLimitMock).toHaveBeenNthCalledWith(
      1,
      `opalert:print:${VENDOR}`,
      1,
      900,
    );
    expect(rateLimitMock).toHaveBeenNthCalledWith(2, "opalert:print", 10, 600);
    // A throttled vendor never touches the global bucket.
    expect(hits.get("opalert:print")).toBe(1);
  });

  it("caps alerts across vendors", async () => {
    for (let i = 0; i < 12; i++)
      await alertOperatorOfPrintFailure(`vendor-${i}`);

    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it("sends nothing when the limiter refuses, as it does on its own error", async () => {
    rateLimitMock.mockResolvedValueOnce(false);
    await alert();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(queries).toHaveLength(0);
  });

  it("counts this vendor's failed jobs, including those with no reason", async () => {
    await alert();

    const [events, jobs] = queries;
    expect(events!.table).toBe("ops_events");
    expect(events!.calls).toEqual(
      expect.arrayContaining([
        ["eq", "vendor_id", VENDOR],
        ["eq", "kind", "print_failed"],
        ["gte", "created_at", expect.any(String)],
        ["limit", 100],
      ]),
    );
    expect(jobs!.table).toBe("print_jobs");
    expect(jobs!.calls).toEqual([
      ["select", "id", { count: "exact", head: true }],
      ["in", "id", ["job-1", "job-2"]],
      ["eq", "vendor_id", VENDOR],
      ["eq", "status", "failed"],
      ["or", "failure_reason.is.null,failure_reason.neq.cancelled"],
      ["neq", "source_kit", "printkit-test"],
      ["neq", "source_kit", "printkit-bench"],
    ]);
  });

  it.each([
    ["the events query fails", "ops_events", { data: null, error: {} }],
    ["no event was recorded", "ops_events", { data: [], error: null }],
    ["the count query fails", "print_jobs", { count: null, error: {} }],
    ["nothing matches", "print_jobs", { count: 0, error: null }],
  ])("reports 1 when %s", async (_name, table, result) => {
    results[table] = result;
    await alert();

    expect(sentBody().count).toBe(1);
  });

  it("reports a reason merqo would reject as unknown", async () => {
    await alert("something_new");

    expect(sentBody().reason).toBe("unknown");
  });

  it("reports a missing reason as unknown", async () => {
    await alertOperatorOfPrintFailure(VENDOR);

    expect(sentBody().reason).toBe("unknown");
  });

  it("logs and skips when the secret is unset", async () => {
    vi.stubEnv("MERQO_CUSTOMER_SECRET", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await alert();

    expect(warn).toHaveBeenCalled();
    expect(rateLimitMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 429, 500])("only logs a %i from merqo", async (status) => {
    fetchMock.mockResolvedValue({ ok: false, status });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(alert()).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith("print failure alert rejected", status);
  });
});
