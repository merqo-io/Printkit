// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { listSupportLabels, listOfflinePrinters, vendorNames } = vi.hoisted(
  () => ({
    listSupportLabels: vi.fn(),
    listOfflinePrinters: vi.fn(),
    vendorNames: vi.fn(),
  }),
);
vi.mock("@/lib/admin/access", () => ({ requireAdmin: vi.fn() }));
vi.mock("./actions", () => ({
  reprintJobAction: vi.fn(),
  cancelJobAction: vi.fn(),
}));
vi.mock("@/lib/admin/support", () => ({
  listSupportLabels,
  listOfflinePrinters,
  vendorNames,
}));
vi.mock("next/navigation", () => ({
  unstable_rethrow: () => {},
  notFound: () => {
    throw new Error("404");
  },
}));

import AdminSupportPage from "./page";

const ID = "8a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";
const vendor = { id: ID, name: "stall@example.test" };
const open = async (params: Record<string, string> = {}) =>
  render(await AdminSupportPage({ searchParams: Promise.resolve(params) }));
const link = (name: string) => screen.getByRole("link", { name });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  listSupportLabels.mockResolvedValue({ rows: [], total: 0 });
  listOfflinePrinters.mockResolvedValue({ rows: [], total: 0 });
  vendorNames.mockResolvedValue(new Map([[ID, vendor.name]]));
});

describe("admin support", () => {
  it("opens on failed print jobs, for an unknown view too", async () => {
    listSupportLabels.mockResolvedValue({
      total: 1,
      rows: [
        {
          id: "j1",
          vendor,
          booth: null,
          source_kit: "qkit",
          status: "failed",
          failure_reason: "printer_offline",
          created_at: "2026-12-26T01:00:00Z",
        },
      ],
    });
    const { container } = await open({ view: "nope" });
    expect(listSupportLabels).toHaveBeenCalledWith("failed", {
      vendor: undefined,
      page: 1,
    });
    expect(link(vendor.name)).toHaveAttribute("href", `/admin/vendors/${ID}`);
    expect(container.querySelector("li")).toHaveTextContent("No booth, qkit");
    expect(screen.getByText("The printer was offline.")).toBeInTheDocument();
    expect(link("Failed")).toHaveAttribute("aria-current", "true");
  });

  it.each([
    ["failed", "failed"],
    ["stuck", "sent"],
    ["unrouted", "queued"],
  ])("tells %s rows apart by order number", async (view, status) => {
    const row = (id: string, order: string | null) => ({
      id,
      order,
      vendor,
      booth: "Front",
      source_kit: "qkit",
      status,
      failure_reason: null,
      created_at: "2026-12-26T01:00:00Z",
    });
    listSupportLabels.mockResolvedValue({
      total: 3,
      rows: [row("j1", "#001"), row("j2", "#002"), row("j3", null)],
    });
    const { container } = await open({ view });
    const [first, second, third] = container.querySelectorAll("li");
    expect(first).toHaveTextContent("Order #001");
    expect(second).toHaveTextContent("Order #002");
    expect(third).toHaveTextContent("No order number");
  });

  it("lists an offline printer", async () => {
    listOfflinePrinters.mockResolvedValue({
      total: 1,
      rows: [
        {
          id: "p1",
          vendor,
          booth: "Front",
          display_name: "Counter",
          catalog_id: "x",
          last_seen_at: null,
        },
      ],
    });
    await open({ view: "offline" });
    expect(screen.getByText("Counter (x)")).toBeInTheDocument();
    expect(screen.getByText("Never seen")).toBeInTheDocument();
  });

  it("names the vendor filtered on and offers to clear it", async () => {
    await open({ view: "stuck", vendor: ID });
    expect(listSupportLabels).toHaveBeenCalledWith("stuck", {
      vendor: ID,
      page: 1,
    });
    expect(link(vendor.name)).toBeInTheDocument();
    expect(link("Show all vendors")).toHaveAttribute(
      "href",
      "/admin/support?view=stuck",
    );
    expect(link("No booth")).toHaveAttribute(
      "href",
      `/admin/support?view=unrouted&vendor=${ID}`,
    );
  });

  it("is a 404 for a vendor that is not an id", async () => {
    await expect(open({ vendor: "abc" })).rejects.toThrow("404");
    expect(listSupportLabels).not.toHaveBeenCalled();
  });

  it("links the pages, keeping the view", async () => {
    listSupportLabels.mockResolvedValue({ rows: [], total: 60 });
    await open({ view: "failed", page: "2" });
    expect(link("Previous page")).toHaveAttribute(
      "href",
      "/admin/support?view=failed",
    );
    expect(link("Next page")).toHaveAttribute(
      "href",
      "/admin/support?view=failed&page=3",
    );
  });

  it("offers the last page when the page is past the end", async () => {
    listSupportLabels.mockResolvedValue({ rows: [], total: 30 });
    await open({ page: "9" });
    expect(link("Go to the last page")).toHaveAttribute(
      "href",
      "/admin/support?view=failed&page=2",
    );
  });

  it("says a failed read could not load, not that the list is empty", async () => {
    listSupportLabels.mockRejectedValue(new Error("boom"));
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load failed print jobs.",
    );
    expect(screen.queryByText("No failed print jobs.")).not.toBeInTheDocument();
  });
});
