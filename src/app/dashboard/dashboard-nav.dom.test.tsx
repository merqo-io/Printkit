// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn().mockReturnValue("/dashboard"),
}));

import { DashboardNav, isActive } from "./dashboard-nav";

describe("isActive", () => {
  it("matches Overview only on the exact path", () => {
    expect(isActive("/dashboard", "/dashboard")).toBe(true);
    expect(isActive("/dashboard/printers", "/dashboard")).toBe(false);
  });

  it("matches a section and its sub-pages", () => {
    expect(isActive("/dashboard/printers/new", "/dashboard/printers")).toBe(
      true,
    );
    expect(isActive("/dashboard/history", "/dashboard/printers")).toBe(false);
  });
});

describe("DashboardNav", () => {
  it("marks only the current link as active, with no duplicate", () => {
    render(<DashboardNav signOut={vi.fn()} accountName="Ada's Prints" />);
    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Overview");
  });

  it("renders the PrintKit wordmark and vendor name", () => {
    render(<DashboardNav signOut={vi.fn()} accountName="Ada's Prints" />);
    expect(
      screen.getByRole("link", { name: "PrintKit dashboard home" }),
    ).toHaveTextContent("PrintKit");
    expect(screen.getAllByText("Ada's Prints").length).toBeGreaterThan(0);
  });

  it("links the avatar menu to the Bluetooth guide", async () => {
    const user = userEvent.setup();
    render(<DashboardNav signOut={vi.fn()} accountName="Ada's Prints" />);
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    expect(
      await screen.findByRole("menuitem", { name: "Bluetooth guide" }),
    ).toHaveAttribute("href", "/guides/bluetooth-printers");
  });

  it("adds the text size control to the account menu", async () => {
    const user = userEvent.setup();
    render(<DashboardNav signOut={vi.fn()} accountName="Ada's Prints" />);
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    expect(await screen.findByText("Preferences")).toBeInTheDocument();
    expect(
      await screen.findByRole("menuitem", { name: "Text size · 100%" }),
    ).toBeInTheDocument();
  });
});
