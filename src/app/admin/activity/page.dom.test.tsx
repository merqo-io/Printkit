// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const { listActivity } = vi.hoisted(() => ({ listActivity: vi.fn() }));
vi.mock("@/lib/admin/access", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/admin/activity", () => ({ listActivity }));

import AdminActivityLogPage from "./page";
import ActivityLoading from "./loading";

const show = async (params: Record<string, string | string[]> = {}) =>
  render(await AdminActivityLogPage({ searchParams: Promise.resolve(params) }));

const ENTRY = {
  id: "a1",
  actor: "staff@example.test",
  action: "bench_booth_created",
  target: "Desk",
  detail: "Booth b1",
  createdAt: "2026-12-01T02:00:00Z",
};

const hrefs = () =>
  screen.getAllByRole("link").map((link) => link.getAttribute("href"));

beforeEach(() => {
  vi.clearAllMocks();
  listActivity.mockResolvedValue({ rows: [ENTRY], total: 1 });
});

describe("admin activity", () => {
  it("lists who, what, target, summary and when", async () => {
    await show();
    expect(screen.getByText(ENTRY.actor)).toBeInTheDocument();
    expect(screen.getAllByText("Bench booth created").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("Desk")).toBeInTheDocument();
    expect(screen.getByText("Booth b1")).toBeInTheDocument();
    expect(screen.getByText(/1 Dec 2026/)).toBeInTheDocument();
  });

  it("filters by a name only old rows use", async () => {
    await show({ action: "bench_booth_created" });
    expect(listActivity).toHaveBeenCalledWith(
      expect.objectContaining({ action: "bench_booth_created" }),
    );
  });

  it("keeps good values and drops bad dates, pages and actions", async () => {
    await show({
      action: "printkit.bench_booth.delete",
      from: "2026-12-01",
      to: "2026-12-02",
      page: "3",
    });
    expect(listActivity).toHaveBeenLastCalledWith({
      action: "printkit.bench_booth.delete",
      from: "2026-12-01",
      to: "2026-12-02",
      page: 3,
    });
    await show({ action: "nope", from: "2026-02-31", page: "-4" });
    expect(listActivity).toHaveBeenLastCalledWith({
      action: null,
      from: null,
      to: null,
      page: 1,
    });
  });

  it("keeps the filters when paging", async () => {
    listActivity.mockResolvedValue({ rows: [ENTRY], total: 60 });
    await show({ from: "2026-12-01" });
    expect(hrefs()).toContain("/admin/activity?from=2026-12-01&page=2");
  });

  it("offers a way back from a page past the end", async () => {
    listActivity.mockResolvedValue({ rows: [], total: 30 });
    await show({ page: "99", to: "2026-12-01" });
    expect(hrefs()).toContain("/admin/activity?to=2026-12-01&page=2");
  });

  it("separates nothing yet from a failed load", async () => {
    listActivity.mockResolvedValue({ rows: [], total: 0 });
    const empty = await show();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    empty.unmount();

    listActivity.mockResolvedValue(null);
    await show({ from: "2026-12-01" });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(hrefs()).toContain("/admin/activity?from=2026-12-01");
  });

  it("has a loading state", () => {
    render(<ActivityLoading />);
    expect(screen.getByRole("heading", { name: "Activity" })).toBeVisible();
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  });
});
