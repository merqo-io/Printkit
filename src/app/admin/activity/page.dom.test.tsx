// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { listActivity, push } = vi.hoisted(() => ({
  listActivity: vi.fn(),
  push: vi.fn(),
}));
vi.mock("@/lib/admin/access", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/admin/activity", async (actual) => ({
  ...(await actual<typeof import("@/lib/admin/activity")>()),
  listActivity,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

import AdminActivityPage from "./page";
import ActivityLoading from "./loading";

const show = async (params: Record<string, string> = {}) =>
  render(await AdminActivityPage({ searchParams: Promise.resolve(params) }));

const ENTRY = {
  id: "a1",
  actor: "11111111-2222-3333-4444-555555555555",
  action: "printer_reset",
  target: "printer-9",
  detail: "Reason: jammed",
  createdAt: "2026-12-01T02:00:00Z",
};

beforeEach(() => vi.clearAllMocks());

describe("admin activity", () => {
  it("lists who, what, target, why and when, with a deleted admin's id", async () => {
    listActivity.mockResolvedValue({
      status: "ok",
      total: 1,
      entries: [ENTRY],
    });
    await show();
    expect(screen.getByText(ENTRY.actor)).toBeInTheDocument();
    expect(screen.getByText("Printer reset")).toBeInTheDocument();
    expect(screen.getByText("printer-9")).toBeInTheDocument();
    expect(screen.getByText("Reason: jammed")).toBeInTheDocument();
    expect(screen.getByText(/1 Dec 2026/)).toBeInTheDocument();
  });

  it("separates nothing yet, no results and failed to load", async () => {
    listActivity.mockResolvedValue({ status: "ok", total: 0, entries: [] });
    const empty = await show();
    expect(screen.getByText("No admin activity yet.")).toBeInTheDocument();
    empty.unmount();

    const filtered = await show({ action: "reset" });
    expect(
      screen.getByText("No results for these filters."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Action contains")).toHaveValue("reset");
    expect(screen.getByRole("link", { name: "Clear" })).toBeInTheDocument();
    filtered.unmount();

    listActivity.mockResolvedValue({ status: "failed" });
    await show({ action: "reset" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load activity.",
    );
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute(
      "href",
      "/admin/activity?action=reset",
    );
  });

  it("pages while keeping the filters", async () => {
    listActivity.mockResolvedValue({
      status: "ok",
      total: 60,
      entries: [ENTRY],
    });
    await show({ from: "2026-12-01" });
    await userEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(push).toHaveBeenCalledWith("/admin/activity?from=2026-12-01&page=2");
  });

  it("goes back to the first page when the page number is past the end", async () => {
    listActivity.mockResolvedValue({ status: "past-end" });
    await expect(show({ page: "99", to: "2026-12-01" })).rejects.toThrow(
      "redirect /admin/activity?to=2026-12-01",
    );
  });

  it("has a loading state", () => {
    render(<ActivityLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading activity");
  });
});
