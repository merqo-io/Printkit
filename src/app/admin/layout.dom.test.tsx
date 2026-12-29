// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/admin/access", () => ({
  requireAdmin: async () => ({ user: { email: "staff@example.test" } }),
}));
vi.mock("@/app/actions/auth", () => ({ signOutAction: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/activity" }));

import AdminLayout from "./layout";

describe("AdminLayout", () => {
  it("frames the page with its sections and sign out", async () => {
    render(await AdminLayout({ children: <p>page content</p> }));
    expect(screen.getByText("page content")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/admin",
    );
    expect(screen.getByRole("link", { name: "Bench booths" })).toHaveAttribute(
      "href",
      "/admin/bench",
    );
    expect(screen.getByRole("link", { name: "Vendors" })).toHaveAttribute(
      "href",
      "/admin/vendors",
    );
    expect(screen.getByText("staff@example.test")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Activity" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
  });
});
