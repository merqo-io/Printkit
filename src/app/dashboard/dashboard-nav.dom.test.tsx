// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn().mockReturnValue("/dashboard"),
}));

import { usePathname } from "next/navigation";
import { DashboardNav, isActive } from "./dashboard-nav";

// Decorations follow the calendar, so the clock is pinned: ORDINARY_DAY by
// default, CHRISTMAS_DAY where a run is wanted.
const ORDINARY_DAY = new Date("2027-04-15T04:00:00Z");
const CHRISTMAS_DAY = new Date("2026-12-10T04:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ORDINARY_DAY);
});

afterEach(() => {
  vi.useRealTimers();
});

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

describe("DashboardNav festive decorations", () => {
  beforeEach(() => {
    vi.setSystemTime(CHRISTMAS_DAY);
  });

  afterEach(() => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
  });

  const renderNav = () =>
    render(<DashboardNav signOut={vi.fn()} accountName="Ada's Prints" />);
  const openMenu = async () => {
    const user = userEvent.setup();
    renderNav();
    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name: "Account menu" }),
    });
  };
  const row = () =>
    screen.queryByRole("menuitem", { name: /Festive decorations/ });

  it("hangs the ornament beside the wordmark, outside the link's hover fade", () => {
    const { container } = renderNav();

    const motif = container.querySelector("header .festive-beside")!;
    expect(motif).not.toBeNull();
    expect(motif.closest("a")).toBeNull();
  });

  it("leaves the ornament off the label designer", () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard/printers/designer");
    const { container } = renderNav();

    expect(container.querySelector(".festive-beside")).toBeNull();
  });

  it("offers the decorations choice in the account menu during a run", async () => {
    await openMenu();
    expect(row()).toHaveTextContent("Subtle");
  });

  it("offers no choice outside a run", async () => {
    vi.setSystemTime(ORDINARY_DAY);
    await openMenu();
    expect(screen.getByRole("menuitem", { name: /Theme/ })).toBeInTheDocument();
    expect(row()).toBeNull();
  });
});
