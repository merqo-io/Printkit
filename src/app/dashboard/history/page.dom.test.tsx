// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { excluded } = vi.hoisted(() => ({
  excluded: vi.fn(() => Promise.resolve({ count: 2 })),
}));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: vi.fn().mockResolvedValue({
    supabase: {
      from: () => ({
        select: () => ({
          eq: () => ({ eq: () => ({ neq: excluded }) }),
        }),
      }),
    },
    user: { id: "vendor-1" },
  }),
}));
vi.mock("@/lib/print-history", async (importOriginal) => ({
  isHistoryCursor: (
    await importOriginal<typeof import("@/lib/print-history")>()
  ).isHistoryCursor,
  listPrintHistoryPage: vi
    .fn()
    .mockImplementation(async (_client, _vendor, options) => ({
      nextCursor: null,
      jobs: [
        {
          id: "job-1",
          vendor_id: "vendor-1",
          job_type: "label",
          location_id: "loc-1",
          print_locations: { label: "Kopitiam Cart" },
          payload: { customer_name: "Ada", order_number: "0007" },
          status: "printed",
          source_kit: "qkit",
          source_ref: "order-1",
          created_at: "2026-08-22T10:00:00Z",
          printed_at: "2026-08-22T10:00:05Z",
        },
        {
          id: "job-2",
          vendor_id: "vendor-1",
          job_type: "label",
          location_id: null,
          print_locations: null,
          payload: { customer_name: "Uma", order_number: "0008" },
          status: "queued",
          source_kit: "qkit",
          source_ref: "order-2",
          created_at: "2026-08-22T11:00:00Z",
          printed_at: null,
        },
      ].filter(
        (job) =>
          !options.unrouted ||
          (job.location_id === null && job.status === "queued"),
      ),
    })),
}));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: vi.fn().mockResolvedValue([]),
}));

vi.mock("../auto-refresh", () => ({
  AutoRefresh: ({ intervalMs }: { intervalMs: number }) => (
    <div data-testid="auto-refresh" data-interval={intervalMs} />
  ),
}));

import { listPrintHistoryPage } from "@/lib/print-history";
import HistoryPage from "./page";

const validCursor = Buffer.from(
  JSON.stringify({
    createdAt: "2026-08-22T10:00:00Z",
    id: "00000000-0000-4000-8000-000000000001",
  }),
).toString("base64url");

describe("HistoryPage", () => {
  it("fills the layout width with no max-w cap", async () => {
    const { container } = render(
      await HistoryPage({ searchParams: Promise.resolve({}) }),
    );
    expect((container.firstElementChild as HTMLElement).className).not.toMatch(
      /max-w-/,
    );
  });

  it("offers Cancel all queued with the queued count", async () => {
    render(await HistoryPage({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getByRole("button", { name: "Cancel all queued" }),
    ).toBeInTheDocument();
    expect(excluded).toHaveBeenCalledWith("source_kit", "printkit-bench");
  });

  it("renders every row when the unrouted filter isn't applied", async () => {
    render(await HistoryPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getAllByText("Ada").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Uma").length).toBeGreaterThan(0);
  });

  it("renders only unrouted, queued rows when ?unrouted=1 is present", async () => {
    render(
      await HistoryPage({ searchParams: Promise.resolve({ unrouted: "1" }) }),
    );
    expect(screen.queryByText("Ada")).not.toBeInTheDocument();
    expect(screen.getAllByText("Uma").length).toBeGreaterThan(0);
  });
});

it("preserves the unrouted filter when browsing older jobs", async () => {
  vi.mocked(listPrintHistoryPage).mockResolvedValueOnce({
    jobs: [],
    nextCursor: "next-page",
  });
  render(
    await HistoryPage({ searchParams: Promise.resolve({ unrouted: "1" }) }),
  );
  expect(screen.getByRole("link", { name: "Older labels" })).toHaveAttribute(
    "href",
    "/dashboard/history?unrouted=1&cursor=next-page",
  );
});

it("offers a return to the newest filtered page", async () => {
  render(
    await HistoryPage({
      searchParams: Promise.resolve({ unrouted: "1", cursor: validCursor }),
    }),
  );
  expect(screen.getByRole("link", { name: "Newest labels" })).toHaveAttribute(
    "href",
    "/dashboard/history?unrouted=1",
  );
  expect(listPrintHistoryPage).toHaveBeenLastCalledWith(
    expect.anything(),
    "vendor-1",
    {
      unrouted: true,
      failed: false,
      cursor: validCursor,
    },
  );
});

it("marks Needs a booth current with ?unrouted=1 and links back to all labels", async () => {
  render(
    await HistoryPage({ searchParams: Promise.resolve({ unrouted: "1" }) }),
  );
  expect(screen.getByRole("link", { name: "Needs a booth" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const all = screen.getByRole("link", { name: "All labels" });
  expect(all).toHaveAttribute("href", "/dashboard/history");
  expect(all).not.toHaveAttribute("aria-current");
});

it("marks All labels current by default and deep-links the booth filter", async () => {
  render(await HistoryPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("link", { name: "All labels" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByRole("link", { name: "Needs a booth" })).toHaveAttribute(
    "href",
    "/dashboard/history?unrouted=1",
  );
});

it.each([{}, { unrouted: "1" }, { status: "failed" }])(
  "treats a malformed cursor as the newest page %o",
  async (filter) => {
    render(
      await HistoryPage({
        searchParams: Promise.resolve({ ...filter, cursor: "garbage" }),
      }),
    );
    expect(listPrintHistoryPage).toHaveBeenLastCalledWith(
      expect.anything(),
      "vendor-1",
      {
        unrouted: "unrouted" in filter,
        failed: "status" in filter,
        cursor: undefined,
      },
    );
    expect(
      screen.queryByRole("link", { name: "Newest labels" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("No older labels.")).not.toBeInTheDocument();
  },
);

it.each([
  ["queued", "15000"],
  ["sent", "15000"],
  ["printed", "60000"],
  ["failed", "60000"],
])("refreshes a page holding a %s job every %s ms", async (status, ms) => {
  vi.mocked(listPrintHistoryPage).mockResolvedValueOnce({
    jobs: [
      {
        id: "job-1",
        location_id: "loc-1",
        payload: {},
        status,
        created_at: "2026-08-22T10:00:00Z",
      } as never,
    ],
    nextCursor: null,
  });
  render(await HistoryPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByTestId("auto-refresh")).toHaveAttribute(
    "data-interval",
    ms,
  );
});

it("does not refresh an older page", async () => {
  render(
    await HistoryPage({
      searchParams: Promise.resolve({ cursor: validCursor }),
    }),
  );
  expect(screen.queryByTestId("auto-refresh")).not.toBeInTheDocument();
});

describe("failed filter", () => {
  async function renderWith(params: Record<string, string>) {
    render(await HistoryPage({ searchParams: Promise.resolve(params) }));
  }
  const options = () => vi.mocked(listPrintHistoryPage).mock.lastCall?.[2];

  it("turns on with ?status=failed and marks Failed current", async () => {
    await renderWith({ status: "failed" });
    expect(options()).toMatchObject({ failed: true, unrouted: false });
    expect(screen.getByRole("link", { name: "Failed" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("link", { name: "All labels" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("ignores any other status value", async () => {
    await renderWith({ status: "printed" });
    expect(options()).toMatchObject({ failed: false, unrouted: false });
    expect(screen.getByRole("link", { name: "All labels" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Failed" })).toHaveAttribute(
      "href",
      "/dashboard/history?status=failed",
    );
  });

  it("gives way to the unrouted filter", async () => {
    await renderWith({ status: "failed", unrouted: "1" });
    expect(options()).toMatchObject({ failed: false, unrouted: true });
    expect(screen.getByRole("link", { name: "Needs a booth" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("keeps the filter on both pager links", async () => {
    vi.mocked(listPrintHistoryPage).mockResolvedValueOnce({
      jobs: [],
      nextCursor: "next-page",
    });
    await renderWith({ status: "failed", cursor: validCursor });
    expect(options()).toMatchObject({ failed: true, cursor: validCursor });
    expect(screen.getByRole("link", { name: "Older labels" })).toHaveAttribute(
      "href",
      "/dashboard/history?status=failed&cursor=next-page",
    );
    expect(screen.getByRole("link", { name: "Newest labels" })).toHaveAttribute(
      "href",
      "/dashboard/history?status=failed",
    );
  });

  it.each([
    [{}, "No failed labels."],
    [{ cursor: validCursor }, "No older labels."],
  ])("says why an empty view is empty %o", async (params, message) => {
    vi.mocked(listPrintHistoryPage).mockResolvedValueOnce({
      jobs: [],
      nextCursor: null,
    });
    await renderWith({ status: "failed", ...params });
    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
  });
});
