// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const { listVendors } = vi.hoisted(() => ({ listVendors: vi.fn() }));
vi.mock("@/lib/admin/access", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/admin/vendors", () => ({ listVendors }));

import AdminVendorsPage from "./page";

const show = async (searchParams: Record<string, string> = {}) =>
  render(
    await AdminVendorsPage({ searchParams: Promise.resolve(searchParams) }),
  );

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("/admin/vendors", () => {
  it("lists each vendor with status, plan and counts", async () => {
    listVendors.mockResolvedValue({
      total: 1,
      rows: [
        {
          id: "v1",
          name: "vendor@example.test",
          href: "/admin/vendors/v1",
          status: "attention",
          plan: { kind: "pass", endsAt: "2026-12-30T00:00:00Z" },
          booths: 2,
          printers: 1,
          recentJobs: 7,
          reason: "2 failed in the last 24 hours",
        },
      ],
    });
    await show({ q: "vendor", status: "attention" });
    expect(listVendors).toHaveBeenCalledWith(
      expect.objectContaining({ q: "vendor", status: "attention", page: 1 }),
    );
    const table = screen.getByRole("table");
    expect(
      within(table).getByRole("link", { name: "vendor@example.test" }),
    ).toHaveAttribute("href", "/admin/vendors/v1");
    for (const text of [
      "Needs attention",
      "Event pass",
      "2",
      "1",
      "7",
      "2 failed in the last 24 hours",
    ]) {
      expect(within(table).getByText(text)).toBeInTheDocument();
    }
  });

  it("says why a vendor needs a look, and None otherwise", async () => {
    const row = {
      id: "v1",
      name: "vendor@example.test",
      href: "/admin/vendors/v1",
      status: "healthy",
      plan: { kind: "free" },
      booths: 1,
      printers: 1,
      recentJobs: 1,
    };
    listVendors.mockResolvedValue({
      total: 2,
      rows: [
        { ...row, reason: null },
        { ...row, id: "v2", reason: "No booth yet" },
      ],
    });
    await show();
    const table = screen.getByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: "Why" }),
    ).toBeInTheDocument();
    expect(within(table).getByText("None")).toBeInTheDocument();
    expect(within(table).getByText("No booth yet")).toBeInTheDocument();
  });

  it("says it could not load, with no rows", async () => {
    listVendors.mockRejectedValue(new Error("boom"));
    await show();
    expect(screen.getByRole("alert")).toHaveTextContent(/could not load/i);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
