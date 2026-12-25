import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyKitAuthMock = vi.fn();
const readMock = vi.fn();

vi.mock("@/lib/kit-auth", () => ({
  verifyKitAuth: (...args: unknown[]) => verifyKitAuthMock(...args),
}));
vi.mock("@/lib/kit-status", () => ({
  readOrderStatuses: (...args: unknown[]) => readMock(...args),
}));

const rpcMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => Promise.resolve({ rpc: rpcMock }),
}));

import { POST } from "./route";

const VENDOR = "11111111-1111-4111-8111-111111111111";

function requestWith(body: unknown) {
  return new Request("https://printkit.test/api/v1/print-jobs/status", {
    method: "POST",
    headers: {
      authorization: "Bearer qkit:secret",
      "content-type": "application/json",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const refs = (n: number) => Array.from({ length: n }, (_, i) => `ref-${i}`);

describe("POST /api/v1/print-jobs/status", () => {
  beforeEach(() => {
    verifyKitAuthMock.mockReset().mockResolvedValue({ kitSlug: "qkit" });
    readMock.mockReset().mockResolvedValue([]);
    rpcMock.mockReset().mockResolvedValue({ data: true, error: null });
  });

  it("returns the orders for the authenticated kit, trimming refs", async () => {
    const orders = [
      {
        source_ref: "a",
        status: "printed",
        attempt_at: "2026-12-24T01:00:00.000000Z",
        failure_reason: null,
      },
    ];
    readMock.mockResolvedValue(orders);

    const res = await POST(
      requestWith({ vendor_id: VENDOR, source_refs: [" a "] }),
    );

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ orders });
    expect(readMock).toHaveBeenCalledWith("qkit", VENDOR, ["a"]);
  });

  it("answers 429 before auth when the IP is limited", async () => {
    rpcMock.mockResolvedValue({ data: false, error: null });
    const req = requestWith({});
    req.headers.set("x-real-ip", "203.0.113.9");

    const res = await POST(req);

    expect(res.status).toBe(429);
    expect(rpcMock).toHaveBeenCalledWith("check_rate_limit", {
      p_key: "kit-ip:203.0.113.9",
      p_limit: 300,
      p_window_seconds: 60,
    });
    expect(verifyKitAuthMock).not.toHaveBeenCalled();
  });

  it("answers 401 without a valid secret", async () => {
    verifyKitAuthMock.mockResolvedValue(null);

    const res = await POST(requestWith({}));

    expect(res.status).toBe(401);
    expect(readMock).not.toHaveBeenCalled();
  });

  it("limits status polls in their own kit bucket", async () => {
    rpcMock.mockResolvedValue({ data: false, error: null });

    const res = await POST(requestWith({}));

    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(rpcMock.mock.calls).toEqual([
      [
        "check_rate_limit",
        { p_key: "kit-status:qkit", p_limit: 600, p_window_seconds: 60 },
      ],
    ]);
    expect(readMock).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "{"],
    ["a bad vendor_id", { vendor_id: "x", source_refs: ["a"] }],
    ["no refs", { vendor_id: VENDOR, source_refs: [] }],
    ["21 refs", { vendor_id: VENDOR, source_refs: refs(21) }],
    ["a blank ref", { vendor_id: VENDOR, source_refs: ["  "] }],
    ["a long ref", { vendor_id: VENDOR, source_refs: ["a".repeat(129)] }],
    ["a ref with a quote", { vendor_id: VENDOR, source_refs: ['a"b'] }],
    ["a ref with a backslash", { vendor_id: VENDOR, source_refs: ["a\\b"] }],
  ])("answers 400 for %s", async (_name, body) => {
    const res = await POST(requestWith(body));

    expect(res.status).toBe(400);
    expect(readMock).not.toHaveBeenCalled();
  });

  it("accepts 20 refs", async () => {
    const res = await POST(
      requestWith({ vendor_id: VENDOR, source_refs: refs(20) }),
    );

    expect(res.status).toBe(200);
  });

  it("answers 503 when the status cannot be read", async () => {
    readMock.mockResolvedValue(null);

    const res = await POST(
      requestWith({ vendor_id: VENDOR, source_refs: ["a"] }),
    );

    expect(res.status).toBe(503);
  });
});
