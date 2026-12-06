import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { isPlatformAdmin, getPrinterByLocation, createPrinter, maybeSingle } =
  vi.hoisted(() => ({
    isPlatformAdmin: vi.fn(),
    getPrinterByLocation: vi.fn(),
    createPrinter: vi.fn(),
    maybeSingle: vi.fn(),
  }));

vi.mock("@/lib/platform-admin", () => ({ isPlatformAdmin }));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => ({ user: { id: "vendor-1" } }),
}));
vi.mock("@/lib/printers", () => ({ createPrinter, getPrinterByLocation }));
vi.mock("@/lib/device-credentials", () => ({
  mintDeviceCredential: async () => "tok",
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle }) }) }),
    }),
  }),
}));

import { startVirtualPrinter } from "./actions";

const LOCATION = "11111111-1111-4111-8111-111111111111";

describe("startVirtualPrinter environment gate", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    maybeSingle.mockResolvedValue({ data: { id: LOCATION } });
    getPrinterByLocation.mockResolvedValue(null);
    createPrinter.mockResolvedValue({ id: "printer-1" });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses a non-admin in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    isPlatformAdmin.mockResolvedValue(false);
    const result = await startVirtualPrinter(LOCATION);
    expect(result).toEqual({
      ok: false,
      error: "Not available in production.",
    });
    expect(createPrinter).not.toHaveBeenCalled();
  });

  it("starts for an admin in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    isPlatformAdmin.mockResolvedValue(true);
    const result = await startVirtualPrinter(LOCATION);
    expect(result).toEqual({ ok: true, token: "tok", printerId: "printer-1" });
  });

  it("still enforces booth ownership for an admin", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    isPlatformAdmin.mockResolvedValue(true);
    maybeSingle.mockResolvedValue({ data: null });
    const result = await startVirtualPrinter(LOCATION);
    expect(result.ok).toBe(false);
    expect(createPrinter).not.toHaveBeenCalled();
  });

  it("still refuses a booth with a real printer for an admin", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    isPlatformAdmin.mockResolvedValue(true);
    getPrinterByLocation.mockResolvedValue({ id: "p", catalog_id: "star" });
    const result = await startVirtualPrinter(LOCATION);
    expect(result.ok).toBe(false);
    expect(createPrinter).not.toHaveBeenCalled();
  });

  it("starts outside production without an admin check", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const result = await startVirtualPrinter(LOCATION);
    expect(result.ok).toBe(true);
    expect(isPlatformAdmin).not.toHaveBeenCalled();
  });
});
