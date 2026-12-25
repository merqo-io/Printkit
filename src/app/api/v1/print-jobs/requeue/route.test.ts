import { describe, it, expect, vi, beforeEach } from "vitest";

const verifyKitAuthMock = vi.fn();
const requeueOrderMock = vi.fn();
const rpcMock = vi.fn();

vi.mock("@/lib/kit-auth", () => ({
  verifyKitAuth: (...args: unknown[]) => verifyKitAuthMock(...args),
}));
vi.mock("@/lib/requeue", () => ({
  requeueOrder: (...args: unknown[]) => requeueOrderMock(...args),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => Promise.resolve({ rpc: rpcMock }),
}));

import { POST } from "./route";

const VENDOR = "6f1c2f0a-3b1e-4f0a-9d55-1a2b3c4d5e6f";

function requestWith(body: unknown) {
  return new Request("https://printkit.test/api/v1/print-jobs/requeue", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const valid = { vendor_id: VENDOR, source_ref: "order-1" };

describe("POST /api/v1/print-jobs/requeue", () => {
  beforeEach(() => {
    verifyKitAuthMock.mockReset().mockResolvedValue({ kitSlug: "qkit" });
    requeueOrderMock.mockReset();
    rpcMock.mockReset().mockResolvedValue({ data: true, error: null });
  });

  it("answers 200 with the contract body", async () => {
    requeueOrderMock.mockResolvedValue({
      ok: true,
      id: "batch-1",
      status: "queued",
      requeued: 2,
      attemptAt: "2026-12-24T10:00:00.123456Z",
    });

    const res = await POST(
      requestWith({ ...valid, location_ref: "booth-ref" }),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: "batch-1",
      status: "queued",
      requeued: 2,
      attempt_at: "2026-12-24T10:00:00.123456Z",
    });
    expect(requeueOrderMock).toHaveBeenCalledWith({
      vendorId: VENDOR,
      sourceKit: "qkit",
      sourceRef: "order-1",
      locationRef: "booth-ref",
    });
  });

  it.each([
    [403, "labels_not_entitled"],
    [404, "order_not_found"],
    [410, "payload_expired"],
    [503, undefined],
  ])("passes a %i refusal through", async (status, code) => {
    requeueOrderMock.mockResolvedValue({
      ok: false,
      status,
      error: "nope",
      code,
    });

    const res = await POST(requestWith(valid));

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({
      error: "nope",
      ...(code ? { code } : {}),
    });
  });

  it("answers 401 on a bad bearer", async () => {
    verifyKitAuthMock.mockResolvedValue(null);

    const res = await POST(requestWith(valid));

    expect(res.status).toBe(401);
    expect(requeueOrderMock).not.toHaveBeenCalled();
  });

  it.each([
    { source_ref: "order-1" },
    { vendor_id: VENDOR, source_ref: " " },
    { vendor_id: VENDOR, source_ref: "x".repeat(129) },
    { ...valid, location_ref: "x".repeat(129) },
    { vendor_id: VENDOR, source_ref: 'order"1' },
    { vendor_id: VENDOR, source_ref: "order\\1" },
  ])("answers 400 for an invalid body %#", async (body) => {
    const res = await POST(requestWith(body));

    expect(res.status).toBe(400);
    expect(requeueOrderMock).not.toHaveBeenCalled();
  });

  it("limits each order to 6 calls a minute", async () => {
    rpcMock.mockImplementation((_name: string, args: { p_key: string }) =>
      Promise.resolve({
        data: !args.p_key.startsWith("requeue:"),
        error: null,
      }),
    );

    const res = await POST(requestWith(valid));

    expect(res.status).toBe(429);
    expect(rpcMock).toHaveBeenCalledWith("check_rate_limit", {
      p_key: "requeue:qkit:order-1",
      p_limit: 6,
      p_window_seconds: 60,
    });
    expect(requeueOrderMock).not.toHaveBeenCalled();
  });
});
