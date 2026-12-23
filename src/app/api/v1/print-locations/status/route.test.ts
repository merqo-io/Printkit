import { describe, it, expect, vi, beforeEach } from "vitest";

const verifyKitAuthMock = vi.fn();
vi.mock("@/lib/kit-auth", () => ({
  verifyKitAuth: (...args: unknown[]) => verifyKitAuthMock(...args),
}));

const resolveActiveLocationMock = vi.fn();
vi.mock("@/lib/print-locations", () => ({
  resolveActiveLocation: (...args: unknown[]) =>
    resolveActiveLocationMock(...args),
}));

const getPrinterByLocationMock = vi.fn();
vi.mock("@/lib/printers", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/printers")>("@/lib/printers");
  return {
    ...actual,
    getPrinterByLocation: (...args: unknown[]) =>
      getPrinterByLocationMock(...args),
  };
});

const sweepLocationMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/job-dispatch", () => ({
  sweepLocation: (...args: unknown[]) => sweepLocationMock(...args),
}));

const publicSiteUrlMock = vi.fn<() => string | null>();
vi.mock("@/lib/site-url", () => ({
  publicSiteUrl: () => publicSiteUrlMock(),
}));

const rpcMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => Promise.resolve({ rpc: rpcMock }),
}));

import { GET } from "./route";

function request(ref = "booth-1"): Request {
  return new Request(
    `https://printkit.test/api/v1/print-locations/status?source_ref=${ref}`,
  );
}

beforeEach(() => {
  verifyKitAuthMock.mockReset().mockResolvedValue({ kitSlug: "qkit" });
  rpcMock.mockReset().mockResolvedValue({ data: true, error: null });
  resolveActiveLocationMock.mockReset();
  getPrinterByLocationMock.mockReset();
  sweepLocationMock.mockClear();
  publicSiteUrlMock.mockReset().mockReturnValue("https://printkit.merqo.io");
});

describe("GET /api/v1/print-locations/status", () => {
  it("answers 429 with Retry-After before touching auth when the IP is limited", async () => {
    rpcMock.mockResolvedValue({ data: false, error: null });
    const req = request();
    req.headers.set("x-real-ip", "203.0.113.9");
    const res = await GET(req);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expect(verifyKitAuthMock).not.toHaveBeenCalled();
  });

  it("rejects a source_ref over 128 characters", async () => {
    const res = await GET(request("x".repeat(129)));
    expect(res.status).toBe(400);
  });

  it("rejects an unauthenticated caller", async () => {
    verifyKitAuthMock.mockResolvedValue(null);
    const res = await GET(request());
    expect(res.status).toBe(401);
    expect(resolveActiveLocationMock).not.toHaveBeenCalled();
  });

  it("rejects a missing source_ref", async () => {
    const res = await GET(
      new Request("https://printkit.test/api/v1/print-locations/status"),
    );
    expect(res.status).toBe(400);
  });

  it("returns a null printer and the printers list for an unknown location", async () => {
    resolveActiveLocationMock.mockResolvedValue(null);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      registered: false,
      printer: null,
      manage_url: "https://printkit.merqo.io/dashboard/printers",
    });
  });

  it("returns a null printer and the picker when the location has none", async () => {
    resolveActiveLocationMock.mockResolvedValue({
      id: "loc-1",
      vendorId: "vendor-1",
    });
    getPrinterByLocationMock.mockResolvedValue(null);
    expect(await (await GET(request())).json()).toEqual({
      registered: true,
      printer: null,
      manage_url:
        "https://printkit.merqo.io/dashboard/printers/new?location=loc-1",
    });
  });

  it("reports the printer and its live state", async () => {
    resolveActiveLocationMock.mockResolvedValue({
      id: "loc-1",
      vendorId: "vendor-1",
    });
    getPrinterByLocationMock.mockResolvedValue({
      id: "printer-1",
      display_name: "Feie FP-N20H",
      catalog_id: "feie-fp-n20h",
      connector: "vendor_cloud",
      last_seen_at: new Date().toISOString(),
    });

    const body = await (await GET(request())).json();
    expect(body.registered).toBe(true);
    expect(body.printer).toMatchObject({
      display_name: "Feie FP-N20H",
      catalog_id: "feie-fp-n20h",
      connector: "vendor_cloud",
      state: "online",
      hardware_verified: false,
    });
    expect(body.manage_url).toBe(
      "https://printkit.merqo.io/dashboard/printers#booth-loc-1",
    );
    expect(sweepLocationMock).toHaveBeenCalledWith("loc-1");
  });

  it("reports offline for a printer that has gone quiet", async () => {
    resolveActiveLocationMock.mockResolvedValue({
      id: "loc-1",
      vendorId: "vendor-1",
    });
    getPrinterByLocationMock.mockResolvedValue({
      id: "printer-1",
      display_name: "Star mC-Label2",
      catalog_id: "star-mc-label2",
      connector: "cloud_poll",
      last_seen_at: new Date(Date.now() - 5 * 60_000).toISOString(),
    });

    const body = await (await GET(request())).json();
    expect(body.printer.state).toBe("offline");
  });

  it("builds the link from the request's origin when no public origin is configured", async () => {
    publicSiteUrlMock.mockReturnValue(null);
    resolveActiveLocationMock.mockResolvedValue(null);

    expect(await (await GET(request())).json()).toEqual({
      registered: false,
      printer: null,
      manage_url: "https://printkit.test/dashboard/printers",
    });
  });

  it("scopes the lookup to the calling kit", async () => {
    resolveActiveLocationMock.mockResolvedValue(null);
    await GET(request("booth-9"));
    expect(resolveActiveLocationMock).toHaveBeenCalledWith("qkit", "booth-9");
  });
});
