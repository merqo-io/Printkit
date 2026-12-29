// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const { getOverview, latestActivity } = vi.hoisted(() => ({
  getOverview: vi.fn(),
  latestActivity: vi.fn(),
}));
vi.mock("@/lib/admin/access", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/admin/overview", () => ({ getOverview }));
vi.mock("@/lib/admin/activity", () => ({ latestActivity }));

import AdminOverviewPage from "./page";
import AdminLoading from "./loading";

const NONE = { count: 0, names: [] };
const QUIET = {
  failed: 0,
  stuck: 0,
  unrouted: 0,
  received: 12,
  printed: 11,
  printers: { offline: 2, total: 5 },
  vendors: {
    total: 9,
    plans: { paid: 3, pass: 1, free: 5 },
    statuses: { attention: 0, stuck: 4 },
  },
  stuckVendors: { count: 0, named: [] },
  shops: { failed: NONE, stuck: NONE, unrouted: NONE },
  people: { emails: new Map(), vendorIds: new Set<string>() },
};
const UNREAD = {
  failed: null,
  stuck: null,
  unrouted: null,
  received: null,
  printed: null,
  printers: null,
  vendors: null,
  stuckVendors: null,
  shops: { failed: null, stuck: null, unrouted: null },
  people: { emails: null, vendorIds: new Set<string>() },
};

const show = async (over: object = {}) => {
  getOverview.mockResolvedValue({ ...QUIET, ...over });
  render(await AdminOverviewPage());
};
const block = (name: string) =>
  screen.getByRole("heading", { name }).closest("section")!;
const cell = (label: string) =>
  within(screen.getByRole("list", { name: "Key numbers" }))
    .getByText(label)
    .closest("li")!;

beforeEach(() => {
  latestActivity.mockResolvedValue([]);
});

describe("admin overview: needs attention", () => {
  it("says nothing needs attention when every check is clear", async () => {
    await show();
    expect(screen.getByText("Nothing needs attention.")).toBeInTheDocument();
  });

  it("says why, names the vendors and links to the Support view", async () => {
    await show({
      failed: 3,
      stuck: 1,
      unrouted: 2,
      shops: {
        failed: {
          count: 5,
          names: ["a@example.test", "b@example.test", "c@example.test"],
        },
        stuck: { count: 4, names: ["a@example.test"] },
        unrouted: { count: 1, names: ["d@example.test"] },
      },
    });
    const list = block("Needs attention");
    for (const [name, view] of [
      ["3 print jobs failed in the last 24 hours", "failed"],
      ["1 print job stuck waiting to print right now", "stuck"],
      ["2 print jobs waiting with no matching booth right now", "unrouted"],
    ] as const) {
      expect(within(list).getByRole("link", { name })).toHaveAttribute(
        "href",
        `/admin/support?view=${view}`,
      );
    }
    expect(list).toHaveTextContent(
      "At a@example.test, b@example.test, c@example.test and 2 more vendors.",
    );
    expect(list).toHaveTextContent("At a@example.test and 3 more vendors.");
    expect(list).toHaveTextContent("At d@example.test.");
  });

  it("uses the singular for one more vendor", async () => {
    await show({
      failed: 2,
      shops: {
        ...QUIET.shops,
        failed: { count: 2, names: ["a@example.test"] },
      },
    });
    expect(block("Needs attention")).toHaveTextContent(
      "At a@example.test and 1 more vendor.",
    );
  });

  it("says the names could not be loaded, not that there are none", async () => {
    await show({
      failed: 2,
      shops: { ...QUIET.shops, failed: { count: 2, names: null } },
    });
    expect(block("Needs attention")).toHaveTextContent(
      "Vendor names could not be loaded.",
    );
  });

  it("never reads all clear when one check failed", async () => {
    await show({ stuck: null, shops: { ...QUIET.shops, stuck: null } });
    expect(block("Needs attention")).toHaveTextContent(
      "Stuck jobs could not be checked",
    );
    expect(
      screen.queryByText("Nothing needs attention."),
    ).not.toBeInTheDocument();
  });
});

const NO_BOOTH = { name: "a@example.test", reason: "No booth yet" };
const NO_PRINTER = { name: "b@example.test", reason: "No printer set up" };

describe("admin overview: stuck vendors", () => {
  it("has no row when no vendor is stuck", async () => {
    await show();
    expect(block("Needs attention")).not.toHaveTextContent(
      /vendors? (is|are) stuck/,
    );
  });

  it("names one stuck vendor with the reason and links to the list", async () => {
    await show({ stuckVendors: { count: 1, named: [NO_BOOTH] } });
    const list = block("Needs attention");
    expect(
      within(list).getByRole("link", { name: "1 vendor is stuck" }),
    ).toHaveAttribute("href", "/admin/vendors?status=stuck");
    expect(list).toHaveTextContent("At a@example.test (No booth yet).");
    expect(
      screen.queryByText("Nothing needs attention."),
    ).not.toBeInTheDocument();
  });

  it("counts the vendors it does not name", async () => {
    const third = { name: "c@example.test", reason: "No booth yet" };
    await show({
      stuckVendors: { count: 5, named: [NO_BOOTH, NO_PRINTER, third] },
    });
    const list = block("Needs attention");
    expect(
      within(list).getByRole("link", { name: "5 vendors are stuck" }),
    ).toBeInTheDocument();
    expect(list).toHaveTextContent(
      "At a@example.test (No booth yet), b@example.test (No printer set up), c@example.test (No booth yet) and 2 more vendors.",
    );
  });

  it("says the names could not be loaded", async () => {
    await show({ stuckVendors: { count: 2, named: null } });
    const list = block("Needs attention");
    expect(list).toHaveTextContent("2 vendors are stuck");
    expect(list).toHaveTextContent("Vendor names could not be loaded.");
  });

  it("never reads all clear when stuck vendors are unread", async () => {
    await show({ vendors: null, stuckVendors: null });
    expect(block("Needs attention")).toHaveTextContent(
      "Stuck vendors could not be checked",
    );
    expect(
      screen.queryByText("Nothing needs attention."),
    ).not.toBeInTheDocument();
  });

  it("comes after the job problems", async () => {
    await show({
      failed: 1,
      unrouted: 1,
      stuckVendors: { count: 1, named: [NO_BOOTH] },
    });
    const links = within(block("Needs attention")).getAllByRole("link");
    expect(links.at(-1)).toHaveTextContent("1 vendor is stuck");
  });
});

describe("admin overview: key numbers", () => {
  it("gives each number its value and time period", async () => {
    await show();
    expect(cell("Vendors")).toHaveTextContent("9");
    expect(cell("Vendors")).toHaveTextContent(
      "Right now: 3 Paid, 1 Event pass, 5 Free",
    );
    expect(cell("Jobs received")).toHaveTextContent("12");
    expect(cell("Jobs received")).toHaveTextContent("Last 24 hours");
    expect(cell("Jobs printed")).toHaveTextContent("11");
    expect(cell("Jobs printed")).toHaveTextContent("Last 24 hours");
    expect(cell("Printers offline")).toHaveTextContent("2");
    expect(cell("Printers offline")).toHaveTextContent(
      "Right now, of 5 that report status. Feie and virtual printers are not counted.",
    );
    const strip = screen.getByRole("list", { name: "Key numbers" });
    expect(
      within(strip).getByRole("link", { name: /Printers offline/ }),
    ).toHaveAttribute("href", "/admin/support?view=offline");
    expect(
      within(strip).getByRole("link", { name: /Vendors/ }),
    ).toHaveAttribute("href", "/admin/vendors");
  });

  it("shows one failed figure as not loaded, never 0", async () => {
    await show({ received: null });
    expect(cell("Jobs received")).toHaveTextContent("Not loaded");
    expect(cell("Jobs received")).toHaveTextContent(
      "Could not load. Reload to try again.",
    );
  });
});

describe("admin overview: vendors by status", () => {
  it("links each count it can make to the filtered vendor list", async () => {
    await show();
    const list = block("Vendors by status right now");
    for (const [name, href] of [
      ["Needs attention 0", "/admin/vendors?status=attention"],
      ["Stuck 4", "/admin/vendors?status=stuck"],
      ["All vendors 9", "/admin/vendors"],
    ] as const) {
      expect(within(list).getByRole("link", { name })).toHaveAttribute(
        "href",
        href,
      );
    }
    expect(within(list).getAllByRole("link")).toHaveLength(3);
  });

  it("shows unread counts as not loaded, never 0", async () => {
    await show({ vendors: null });
    const list = block("Vendors by status right now");
    expect(within(list).getAllByText("Not loaded")).toHaveLength(3);
    expect(within(list).queryByText("0")).not.toBeInTheDocument();
  });
});

describe("admin overview: recent activity", () => {
  it("lists what happened, linking vendors, with a way to all of it", async () => {
    latestActivity.mockResolvedValue([
      {
        id: "a1",
        actor: "v@example.test",
        action: "printer_paired",
        target: "v@example.test",
        targetHref: "/admin/vendors/v1",
        createdAt: "2026-12-25T01:00:00Z",
      },
    ]);
    await show();
    const panel = block("Recent activity");
    expect(panel).toHaveTextContent("Printer paired");
    expect(
      within(panel).getByRole("link", { name: "v@example.test" }),
    ).toHaveAttribute("href", "/admin/vendors/v1");
    expect(
      within(panel).getByRole("link", { name: "All activity" }),
    ).toHaveAttribute("href", "/admin/activity");
  });

  it("reads with the users the overview already has", async () => {
    await show();
    expect(latestActivity).toHaveBeenLastCalledWith(8, QUIET.people);
  });

  it("says when the names could not be loaded", async () => {
    await show({ people: { emails: null, vendorIds: new Set() } });
    expect(block("Recent activity")).toHaveTextContent(
      "Names could not be loaded, so ids are shown.",
    );
  });

  it("says there is none yet", async () => {
    await show();
    expect(block("Recent activity")).toHaveTextContent("No activity yet.");
  });

  it("says it could not load, not that there is none", async () => {
    latestActivity.mockResolvedValue(null);
    await show();
    const panel = block("Recent activity");
    expect(within(panel).getByRole("alert")).toHaveTextContent(
      "Could not load recent activity. Reload to try again.",
    );
    expect(panel).not.toHaveTextContent("No activity yet.");
  });
});

describe("admin overview: states", () => {
  it("shows a failed read of everything as a failure, never all clear", async () => {
    latestActivity.mockResolvedValue(null);
    await show(UNREAD);
    const alerts = screen
      .getAllByRole("alert")
      .map((alert) => alert.textContent);
    for (const text of [
      "Could not load what needs attention.",
      "Could not load the key numbers.",
      "Could not load recent activity. Reload to try again.",
    ]) {
      expect(alerts).toContainEqual(expect.stringContaining(text));
    }
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Nothing needs attention."),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["Vendors", "vendors"],
    ["Printers offline", "printers"],
  ])("shows %s as not loaded when unread", async (label, key) => {
    await show({ [key]: null });
    expect(cell(label)).toHaveTextContent("Not loaded");
  });

  it("has a loading state", () => {
    render(<AdminLoading />);
    expect(screen.getAllByRole("status")[0]).toHaveTextContent("Loading");
  });
});
