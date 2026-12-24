// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { BoothGroup } from "./virtual-printer-panel";

const { requireAdmin, listActiveLocations, listShowcaseVendors } = vi.hoisted(
  () => ({
    requireAdmin: vi.fn(),
    listActiveLocations: vi.fn(),
    listShowcaseVendors: vi.fn(),
  }),
);

vi.mock("@/lib/admin/access", () => ({
  requireAdmin,
  adminMetadata: vi.fn(),
}));
vi.mock("@/lib/print-locations", () => ({ listActiveLocations }));
vi.mock("@/lib/admin/showcase", () => ({ listShowcaseVendors }));
vi.mock("./virtual-printer-panel", () => ({
  VirtualPrinterPanel: ({ groups }: { groups: BoothGroup[] }) => (
    <ul>
      {groups.map((group) => (
        <li key={group.key}>
          {group.label}: {group.locations.map((l) => l.label).join(", ")}
        </li>
      ))}
    </ul>
  ),
}));

import AdminVirtualPrinterPage from "./page";

const booths: Record<string, { id: string; label: string }[]> = {
  "admin-1": [{ id: "a", label: "Mine" }],
  "vendor-2": [{ id: "b", label: "Theirs" }],
  "vendor-3": [],
};

const accounts = [
  { vendorId: "admin-1", label: "Admin again" },
  { vendorId: "vendor-2", label: "Demo cart" },
  { vendorId: "vendor-3", label: "Empty cart" },
];

const show = async () => render(await AdminVirtualPrinterPage());
const rows = () =>
  screen.queryAllByRole("listitem").map((li) => li.textContent);

describe("AdminVirtualPrinterPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireAdmin.mockResolvedValue({ user: { id: "admin-1" } });
    listActiveLocations.mockImplementation(async (id: string) => booths[id]);
    listShowcaseVendors.mockResolvedValue({ status: "ok", accounts });
  });

  it("reads nothing for a non-admin", async () => {
    requireAdmin.mockRejectedValue(new Error("404"));
    await expect(AdminVirtualPrinterPage()).rejects.toThrow("404");
    expect(listActiveLocations).not.toHaveBeenCalled();
    expect(listShowcaseVendors).not.toHaveBeenCalled();
  });

  it("puts own booths first, without duplicates or empty accounts", async () => {
    await show();
    expect(rows()).toEqual(["Your booths: Mine", "Demo cart: Theirs"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers showcase booths when the admin has none", async () => {
    listActiveLocations.mockImplementation(async (id: string) =>
      id === "admin-1" ? [] : booths[id],
    );
    await show();
    expect(rows()).toEqual(["Demo cart: Theirs"]);
  });

  it("keeps own booths and says so when showcase booths cannot load", async () => {
    listShowcaseVendors.mockResolvedValue({ status: "failed" });
    await show();
    expect(rows()).toEqual(["Your booths: Mine"]);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Showcase booths could not be loaded",
    );
  });

  it("shows the hint when there is no booth at all", async () => {
    listActiveLocations.mockResolvedValue([]);
    await show();
    expect(screen.getByText(/no booths have printing/i)).toBeInTheDocument();
  });
});
