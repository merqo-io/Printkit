const ATTEMPT_AT = "2026-10-08T01:00:00.123456+00:00";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const maybeSingleMock = vi.fn();
const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
const selectMock = vi.fn(() => ({ eq: eqMock }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ select: selectMock }) }),
}));

import { notifyKitPrintStatus } from "./kit-callback";

const originalFetch = global.fetch;

// Runs the retry backoff without waiting it out.
async function settle(pending: Promise<void>): Promise<void> {
  await vi.runAllTimersAsync();
  await pending;
}

describe("notifyKitPrintStatus", () => {
  beforeEach(() => {
    maybeSingleMock.mockReset();
    selectMock.mockClear();
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("does nothing (no throw) when the kit_api_keys lookup errors", async () => {
    maybeSingleMock.mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      notifyKitPrintStatus("qkit", "order-1", "failed", ATTEMPT_AT),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["printkit-test", "printkit-bench"])(
    "never looks up or calls a kit for a %s print",
    async (slug) => {
      maybeSingleMock.mockResolvedValue({
        data: { callback_url: "https://qkit.test/cb", callback_secret: "s" },
        error: null,
      });
      const fetchMock = vi.fn();
      global.fetch = fetchMock as unknown as typeof fetch;

      await notifyKitPrintStatus(slug, "ref", "printed", ATTEMPT_AT);
      expect(selectMock).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("does nothing (no throw) when the kit has no row at all", async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null });
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      notifyKitPrintStatus("unconfigured-kit", "order-1", "failed", ATTEMPT_AT),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing (no throw) when callback_url is set but callback_secret is null", async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        callback_url: "https://qkit.test/api/printkit/print-status",
        callback_secret: null,
      },
      error: null,
    });
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await notifyKitPrintStatus("qkit", "order-1", "failed", ATTEMPT_AT);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing (no throw) when callback_secret is set but callback_url is null", async () => {
    maybeSingleMock.mockResolvedValue({
      data: { callback_url: null, callback_secret: "shared-secret" },
      error: null,
    });
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await notifyKitPrintStatus("qkit", "order-1", "failed", ATTEMPT_AT);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("POSTs the configured kit's callback_url with a bearer token and the source_ref/status", async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        callback_url: "https://qkit.test/api/printkit/print-status",
        callback_secret: "shared-secret",
      },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as unknown as typeof fetch;

    await notifyKitPrintStatus("qkit", "order-1", "failed", ATTEMPT_AT);

    expect(eqMock).toHaveBeenCalledWith("kit_slug", "qkit");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://qkit.test/api/printkit/print-status");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer shared-secret");
    expect(JSON.parse(init.body)).toEqual({
      source_ref: "order-1",
      order_id: "order-1",
      status: "failed",
      attempt_at: "2026-10-08T01:00:00.123456Z",
    });
  });

  it("adds the copy name for a receipt job", async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        callback_url: "https://qkit.test/api/printkit/print-status",
        callback_secret: "shared-secret",
      },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as unknown as typeof fetch;

    await notifyKitPrintStatus(
      "qkit",
      { ref: "order-1", variant: "kitchen" },
      "printed",
      ATTEMPT_AT,
    );

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      source_ref: "order-1",
      variant: "kitchen",
    });
  });

  it("never throws when the fetch itself rejects", async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        callback_url: "https://qkit.test/api/printkit/print-status",
        callback_secret: "shared-secret",
      },
      error: null,
    });
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
    global.fetch = fetchMock as unknown as typeof fetch;

    vi.useFakeTimers();
    const pending = expect(
      notifyKitPrintStatus("qkit", "order-1", "printed", ATTEMPT_AT),
    ).resolves.toBeUndefined();
    await settle(pending);
    vi.useRealTimers();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never throws on a non-2xx response", async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        callback_url: "https://qkit.test/api/printkit/print-status",
        callback_secret: "shared-secret",
      },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    global.fetch = fetchMock as unknown as typeof fetch;

    vi.useFakeTimers();
    const pending = expect(
      notifyKitPrintStatus("qkit", "order-1", "printed", ATTEMPT_AT),
    ).resolves.toBeUndefined();
    await settle(pending);
    vi.useRealTimers();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

it("contains rejected callback configuration lookups", async () => {
  maybeSingleMock.mockRejectedValueOnce(new Error("database unavailable"));
  await expect(
    notifyKitPrintStatus("qkit", "order-1", "failed", ATTEMPT_AT),
  ).resolves.toBeUndefined();
});

it.each([
  ["2026-10-08T01:00:00.123456+00:00", "2026-10-08T01:00:00.123456Z"],
  ["2026-10-08T01:00:00.123456Z", "2026-10-08T01:00:00.123456Z"],
  ["2026-10-08T01:00:00.123+00:00", "2026-10-08T01:00:00.123000Z"],
  ["2026-10-08T01:00:00Z", "2026-10-08T01:00:00.000000Z"],
])("preserves UTC database attempt precision %s", async (input, expected) => {
  maybeSingleMock.mockResolvedValue({
    data: {
      callback_url: "https://qkit.test/api/printkit/print-status",
      callback_secret: "shared-secret",
    },
    error: null,
  });
  const fetchMock = vi.fn().mockResolvedValue({ ok: true });
  global.fetch = fetchMock as unknown as typeof fetch;
  try {
    await notifyKitPrintStatus("qkit", "order-1", "printed", input);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).attempt_at).toBe(
      expected,
    );
  } finally {
    global.fetch = originalFetch;
  }
});
it.each([
  "",
  "not-a-timestamp",
  "2026-10-08T01:00:00.123456+08:00",
  "2026-02-30T01:00:00.123456Z",
  "2026-10-08T01:00:00.1234567Z",
])("skips unsafe or unsupported attempt identity %j", async (input) => {
  const fetchMock = vi.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  try {
    await expect(
      notifyKitPrintStatus("qkit", "order-1", "failed", input),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    global.fetch = originalFetch;
  }
});

describe("callback URL guard", () => {
  async function run(url: string) {
    maybeSingleMock.mockResolvedValue({
      data: { callback_url: url, callback_secret: "s3cret" },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock as unknown as typeof fetch;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await notifyKitPrintStatus("qkit", "order-1", "printed", ATTEMPT_AT);
    const logged = JSON.stringify(errSpy.mock.calls);
    errSpy.mockRestore();
    return { fetchMock, logged };
  }

  it("does not send the secret to an http URL", async () => {
    const { fetchMock, logged } = await run("http://qkit.test/cb");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logged).not.toContain("s3cret");
  });

  it("does not send the secret to a URL with credentials", async () => {
    const { fetchMock, logged } = await run("https://user:pw@qkit.test/cb");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logged).not.toContain("pw@");
    expect(logged).not.toContain("s3cret");
  });

  it("does not send the secret to an unparseable URL", async () => {
    const { fetchMock, logged } = await run("not a url");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logged).not.toContain("not a url");
    expect(logged).not.toContain("s3cret");
  });

  it("refuses redirects so the secret stays with the vetted URL", async () => {
    const { fetchMock } = await run("https://qkit.test/cb");
    expect(fetchMock.mock.calls[0][1].redirect).toBe("error");
  });

  it("resolves when fetch rejects with an error quoting the URL", async () => {
    maybeSingleMock.mockResolvedValue({
      data: { callback_url: "https://qkit.test/cb", callback_secret: "s3cret" },
      error: null,
    });
    global.fetch = vi
      .fn()
      .mockRejectedValue(
        new Error("fetch failed for https://qkit.test/cb"),
      ) as unknown as typeof fetch;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      notifyKitPrintStatus("qkit", "order-1", "printed", ATTEMPT_AT),
    ).resolves.toBeUndefined();
    expect(JSON.stringify(errSpy.mock.calls)).not.toContain("s3cret");
    errSpy.mockRestore();
  });

  it("sends to an https URL", async () => {
    const { fetchMock } = await run("https://qkit.test/cb");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
      "Bearer s3cret",
    );
  });
});

describe("notifyKitPrintStatus retries", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    maybeSingleMock.mockReset().mockResolvedValue({
      data: { callback_url: "https://qkit.test/cb", callback_secret: "s" },
      error: null,
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    global.fetch = originalFetch;
  });

  async function attempts(fetchMock: ReturnType<typeof vi.fn>) {
    global.fetch = fetchMock as unknown as typeof fetch;
    await settle(
      notifyKitPrintStatus("qkit", "order-1", "printed", ATTEMPT_AT),
    );
    return fetchMock.mock.calls.length;
  }

  it.each([429, 500, 503])("retries a %i", async (status) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status });
    expect(await attempts(fetchMock)).toBe(3);
  });

  it.each([400, 401, 404, 409])("does not retry a %i", async (status) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status });
    expect(await attempts(fetchMock)).toBe(1);
  });

  it("retries a timeout and stops at the first success", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"))
      .mockResolvedValue({ ok: true, status: 200 });
    expect(await attempts(fetchMock)).toBe(2);
    const bodies = fetchMock.mock.calls.map((c) => c[1].body);
    expect(bodies[1]).toBe(bodies[0]);
  });

  it("starts no attempt past the deadline", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => {
      vi.advanceTimersByTime(9_900);
      return { ok: false, status: 500 };
    });
    expect(await attempts(fetchMock)).toBe(1);
  });
});
