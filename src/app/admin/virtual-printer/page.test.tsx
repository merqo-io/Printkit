import { describe, it, expect, vi, beforeEach } from "vitest";

const { requireAdmin, listActiveLocations } = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  listActiveLocations: vi.fn(),
}));

vi.mock("@/lib/admin/access", () => ({
  requireAdmin,
  adminMetadata: vi.fn(),
}));
vi.mock("@/lib/print-locations", () => ({ listActiveLocations }));
vi.mock("./virtual-printer-panel", () => ({ VirtualPrinterPanel: () => null }));

import AdminVirtualPrinterPage from "./page";

describe("AdminVirtualPrinterPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireAdmin.mockResolvedValue({ user: { id: "admin-1" } });
    listActiveLocations.mockResolvedValue([]);
  });

  it("reads nothing for a non-admin", async () => {
    requireAdmin.mockRejectedValue(new Error("404"));
    await expect(AdminVirtualPrinterPage()).rejects.toThrow("404");
    expect(listActiveLocations).not.toHaveBeenCalled();
  });

  it("lists the admin's own booths", async () => {
    await expect(AdminVirtualPrinterPage()).resolves.toBeTruthy();
    expect(listActiveLocations).toHaveBeenCalledWith("admin-1");
  });
});
