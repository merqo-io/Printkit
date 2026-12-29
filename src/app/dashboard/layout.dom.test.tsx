// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";

const nav = vi.hoisted(() => ({ path: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));

vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: vi.fn().mockResolvedValue({
    supabase: {},
    user: { id: "vendor-1", email: "vendor@test.dev", user_metadata: {} },
  }),
}));
vi.mock("@/lib/merqo-vendor-profile", () => ({
  getOrCreateVendorProfile: vi
    .fn()
    .mockResolvedValue({ stall_name: "Ada's Prints" }),
}));
vi.mock("@/app/actions/auth", () => ({ signOutAction: vi.fn() }));
vi.mock("./dashboard-nav", () => ({
  DashboardNav: ({ accountName }: { accountName: string }) => (
    <div>{accountName}</div>
  ),
}));
vi.mock("@merqo/ui", async (importActual) => ({
  ...(await importActual<typeof import("@merqo/ui")>()),
  Footer: ({ copyright }: { copyright: string }) => (
    <footer>
      <span>{copyright}</span>
      <a href="/legal/terms">Terms</a>
      <a href="/legal/privacy">Privacy</a>
    </footer>
  ),
}));

import DashboardLayout from "./layout";
import { getOrCreateVendorProfile } from "@/lib/merqo-vendor-profile";

// Decorations follow the calendar, so the clock is pinned: ORDINARY_DAY by
// default, CHRISTMAS_DAY where a run is wanted.
const ORDINARY_DAY = new Date("2026-04-15T04:00:00Z");
const CHRISTMAS_DAY = new Date("2026-12-10T04:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ORDINARY_DAY);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DashboardLayout", () => {
  it("renders the nav with the vendor's stall name and the page content", async () => {
    render(await DashboardLayout({ children: <p>page content</p> }));
    expect(screen.getByText("Ada's Prints")).toBeInTheDocument();
    expect(screen.getByText("page content")).toBeInTheDocument();
  });

  it("shows the email local part, never the full email, for a blank stall name", async () => {
    vi.mocked(getOrCreateVendorProfile).mockResolvedValueOnce({
      stall_name: "  ",
    } as never);
    render(await DashboardLayout({ children: <p>page content</p> }));
    expect(screen.getByText("vendor")).toBeInTheDocument();
    expect(screen.queryByText("vendor@test.dev")).not.toBeInTheDocument();
  });

  it("uses the QKit main container rhythm", async () => {
    render(await DashboardLayout({ children: <p>page content</p> }));
    const main = screen.getByRole("main");
    expect(main).toHaveClass("mx-auto", "max-w-7xl", "px-5", "py-7");
    expect(main).not.toHaveClass("pb-16");
  });

  it("renders the shared family footer with the legal links", async () => {
    render(await DashboardLayout({ children: <p>page content</p> }));
    expect(screen.getByText("© 2026 merqo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "/legal/terms",
    );
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/legal/privacy",
    );
  });
});

describe("DashboardLayout festive decorations", () => {
  // jsdom has no matchMedia, which the festive strip reads to size itself.
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: false })),
    );
    vi.setSystemTime(CHRISTMAS_DAY);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    nav.path = "/dashboard";
  });

  const page = () => DashboardLayout({ children: <div>page content</div> });

  it("puts the strip between the nav and main, and the pattern last in main", async () => {
    const { container } = render(await page());

    const main = container.querySelector("main")!;
    expect(main.previousElementSibling).toHaveAttribute(
      "data-festive",
      "strip",
    );
    expect(main.lastElementChild).toHaveAttribute("data-festive", "backdrop");
    expect(main).toHaveClass("flex", "flex-col", "w-full", "print:block");
  });

  it("includes the decorations in the server HTML", async () => {
    const html = renderToString(await page());

    expect(html).toContain('data-festive="strip"');
    expect(html).toContain('data-festive="backdrop"');
  });

  it("keeps the label designer plain, in the server HTML too", async () => {
    nav.path = "/dashboard/printers/designer";
    const html = renderToString(await page());

    expect(html).not.toContain("data-festive");
    expect(html).toContain("page content");
  });

  it("drops the decorations on the way into the designer and restores them on the way out", async () => {
    const { container, rerender } = render(await page());
    const festive = () =>
      Array.from(
        container.querySelectorAll(
          '[data-festive="strip"], [data-festive="backdrop"]',
        ),
        (node) => node.getAttribute("data-festive"),
      );
    expect(festive()).toEqual(["strip", "backdrop"]);

    nav.path = "/dashboard/printers/designer";
    rerender(await page());
    expect(container.querySelector("[data-festive]")).toBeNull();

    nav.path = "/dashboard";
    rerender(await page());
    expect(festive()).toEqual(["strip", "backdrop"]);
  });

  it("renders nothing festive outside a run", async () => {
    vi.setSystemTime(ORDINARY_DAY);
    const { container } = render(await page());

    expect(
      container.querySelector("[data-festive], .festive-beside"),
    ).toBeNull();
    expect(container.querySelector("main")!.childElementCount).toBe(1);
  });
});
