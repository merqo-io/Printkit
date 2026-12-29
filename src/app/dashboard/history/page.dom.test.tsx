// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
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
  ...(await importOriginal<typeof import("@/lib/print-history")>()),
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
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: vi.fn().mockResolvedValue([]),
}));

const { selectReprintable, summaries } = vi.hoisted(() => ({
  selectReprintable: vi.fn(),
  summaries: vi.fn(),
}));
vi.mock("@/lib/reprint-all", () => ({ selectReprintable }));
vi.mock("@/lib/location-printer-summaries", () => ({
  listLocationPrinterSummaries: summaries,
}));
vi.mock("./reprint-all-button", () => ({
  ReprintAllButton: (props: object) => (
    <div data-testid="reprint-all">{JSON.stringify(props)}</div>
  ),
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
      search: "",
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
        search: "",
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

describe("HistoryPage reprint all", () => {
  const selection = {
    ids: ["a", "b"],
    remaining: 1,
    needBooth: 1,
    mayHavePrinted: true,
    locationIds: ["loc-1", "loc-2"],
  };
  const booth = (id: string, label: string, state: string) => ({
    location: { id, label },
    state,
  });
  const show = async (params: { status?: string; cursor?: string }) => {
    render(await HistoryPage({ searchParams: Promise.resolve(params) }));
    return screen.queryByTestId("reprint-all");
  };

  beforeEach(() => {
    selectReprintable.mockReset().mockResolvedValue(selection);
    summaries
      .mockReset()
      .mockResolvedValue([
        booth("loc-1", "Cart A", "online"),
        booth("loc-2", "Cart B", "offline"),
        booth("loc-3", "Cart C", "offline"),
      ]);
  });

  it("offers it on the newest failed page, naming offline target booths", async () => {
    const button = await show({ status: "failed" });
    expect(JSON.parse(button!.textContent!)).toEqual({
      count: 2,
      remaining: 1,
      needBooth: 1,
      mayHavePrinted: true,
      offlineBooths: ["Cart B"],
    });
  });

  it.each([{}, { status: "failed", cursor: validCursor }])(
    "stays hidden for %o",
    async (params) => {
      expect(await show(params)).toBeNull();
      expect(selectReprintable).not.toHaveBeenCalled();
    },
  );

  it.each([null, { ...selection, ids: [] }])(
    "stays hidden when the selection is %o",
    async (result) => {
      selectReprintable.mockResolvedValue(result);
      expect(await show({ status: "failed" })).toBeNull();
    },
  );
});

describe("HistoryPage search", () => {
  const show = async (
    params: Record<string, string | string[] | undefined>,
  ) => {
    render(await HistoryPage({ searchParams: Promise.resolve(params) }));
  };
  const options = () => vi.mocked(listPrintHistoryPage).mock.lastCall?.[2];
  const href = (name: string) =>
    screen.getByRole("link", { name }).getAttribute("href");

  beforeEach(() => {
    selectReprintable.mockReset();
  });

  it("searches, and keeps q URL-encoded on the pager and filter links", async () => {
    vi.mocked(listPrintHistoryPage).mockResolvedValueOnce({
      jobs: [],
      nextCursor: "next-page",
    });
    await show({ q: " #A&1 ", status: "failed", cursor: validCursor });
    expect(options()).toMatchObject({ search: "A&1", failed: true });
    expect(
      screen.getByRole("searchbox", { name: "Search labels" }),
    ).toHaveValue("A&1");
    expect(href("Older labels")).toBe(
      "/dashboard/history?status=failed&q=A%261&cursor=next-page",
    );
    expect(href("Newest labels")).toBe(
      "/dashboard/history?status=failed&q=A%261",
    );
    expect(href("All labels")).toBe("/dashboard/history?q=A%261");
    expect(href("Failed")).toBe("/dashboard/history?status=failed&q=A%261");
    expect(href("Needs a booth")).toBe("/dashboard/history?unrouted=1&q=A%261");
  });

  it("neither offers nor computes Reprint all failed while searching", async () => {
    await show({ q: "Ada", status: "failed" });
    expect(screen.queryByTestId("reprint-all")).not.toBeInTheDocument();
    expect(selectReprintable).not.toHaveBeenCalled();
  });

  it("does not offer Cancel all queued beside results", async () => {
    await show({ q: "Ada" });
    expect(screen.getAllByText("Ada").length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Cancel all queued" }),
    ).not.toBeInTheDocument();
  });

  it("keeps refreshing the newest page", async () => {
    await show({ q: "Ada" });
    expect(screen.getByTestId("auto-refresh")).toBeInTheDocument();
  });

  it.each([{}, { unrouted: "1" }, { status: "failed" }])(
    "says nothing matches, and why old labels can't be found %o",
    async (filter) => {
      vi.mocked(listPrintHistoryPage).mockResolvedValueOnce({
        jobs: [],
        nextCursor: null,
      });
      await show({ ...filter, q: "Zed" });
      expect(screen.getByText("No matching labels.")).toBeInTheDocument();
      expect(
        screen.getByText(/No label matches "Zed".*older than 90 days/),
      ).toBeInTheDocument();
    },
  );

  it.each([{ q: "" }, { q: "%%" }, { q: ["Ada", "Uma"] }])(
    "ignores %o",
    async (params) => {
      await show(params);
      expect(options()).toMatchObject({ search: "" });
      expect(href("All labels")).toBe("/dashboard/history");
    },
  );
});
