import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { isPlatformAdmin, notFound } = vi.hoisted(() => ({
  isPlatformAdmin: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/platform-admin", () => ({ isPlatformAdmin }));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => ({ user: { id: "vendor-1" } }),
}));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: async () => [],
}));
vi.mock("@/components/printers-back-link", () => ({
  PrintersBackLink: () => null,
}));
vi.mock("./virtual-printer-panel", () => ({ VirtualPrinterPanel: () => null }));

import VirtualPrinterPage from "./page";

describe("VirtualPrinterPage environment gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("404s a non-admin in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    isPlatformAdmin.mockResolvedValue(false);
    await expect(VirtualPrinterPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });

  it("renders for an admin in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    isPlatformAdmin.mockResolvedValue(true);
    await expect(VirtualPrinterPage()).resolves.toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("renders outside production without an admin check", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    await expect(VirtualPrinterPage()).resolves.toBeTruthy();
    expect(isPlatformAdmin).not.toHaveBeenCalled();
  });
});
