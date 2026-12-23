// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { getOverview } = vi.hoisted(() => ({ getOverview: vi.fn() }));
vi.mock("@/lib/admin/access", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/admin/overview", () => ({ getOverview }));

import AdminOverviewPage from "./page";
import AdminLoading from "./loading";

const QUIET = {
  failed: 0,
  stuck: 0,
  unrouted: 0,
  received: 12,
  printed: 11,
  printers: { offline: 2, total: 5 },
};

describe("admin overview", () => {
  it("says nothing needs attention when every check is clear", async () => {
    getOverview.mockResolvedValue(QUIET);
    render(await AdminOverviewPage());
    expect(screen.getByText("Nothing needs attention.")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Right now, of 5 that report status. Feie and virtual printers are not counted.",
      ),
    ).toBeInTheDocument();
  });

  it("lists only the checks with something in them", async () => {
    getOverview.mockResolvedValue({ ...QUIET, failed: 3 });
    render(await AdminOverviewPage());
    expect(screen.getByText("Failed jobs")).toBeInTheDocument();
    expect(screen.queryByText("Stuck jobs")).not.toBeInTheDocument();
  });

  it("shows a failed read as a failure, never as 0 or all clear", async () => {
    getOverview.mockResolvedValue({
      failed: null,
      stuck: null,
      unrouted: null,
      received: null,
      printed: null,
      printers: null,
    });
    render(await AdminOverviewPage());
    expect(screen.getAllByText("Not loaded")).toHaveLength(6);
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nothing needs attention."),
    ).not.toBeInTheDocument();
  });

  it("has a loading state", () => {
    render(<AdminLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
  });
});
