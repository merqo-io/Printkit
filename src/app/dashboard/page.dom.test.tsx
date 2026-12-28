// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: vi.fn().mockResolvedValue({
    supabase: {},
    user: { id: "vendor-1", email: "vendor@example.com" },
  }),
}));
vi.mock("@/lib/print-jobs-list", () => ({
  listPrintJobs: vi.fn().mockResolvedValue([]),
  countUnroutedJobs: vi.fn().mockResolvedValue(0),
  countFailedJobs: vi.fn().mockResolvedValue(0),
  hasPrintedJob: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/waiting-jobs", () => ({
  countWaitingJobs: vi.fn().mockResolvedValue(0),
}));
vi.mock("@/lib/sticker-design-status", () => ({
  hasStickerDesign: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/location-printer-summaries", () => ({
  listLocationPrinterSummaries: vi.fn().mockResolvedValue([]),
}));

const labelAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vendor-entitlement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vendor-entitlement")>()),
  vendorHasLabelAccess: labelAccess,
}));
vi.mock("@/lib/job-dispatch", () => ({
  sweepVendorJobs: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { listLocationPrinterSummaries } from "@/lib/location-printer-summaries";
import {
  countFailedJobs,
  countUnroutedJobs,
  hasPrintedJob,
  listPrintJobs,
} from "@/lib/print-jobs-list";
import { countWaitingJobs } from "@/lib/waiting-jobs";
import { hasStickerDesign } from "@/lib/sticker-design-status";
import { sweepVendorJobs } from "@/lib/job-dispatch";
import DashboardPage from "./page";

function booth(state: "online" | "offline" | "not_set_up") {
  return {
    location: { id: "loc-1", label: "Kopitiam Cart", source_ref: "booth-1" },
    printer: {
      location_id: "loc-1",
      display_name: "Feie FP-N20H",
      connector: "vendor_cloud",
      catalog_id: "feie-fp-n20h",
      last_seen_at: new Date().toISOString(),
    },
    state,
  };
}

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.mocked(listLocationPrinterSummaries).mockReset().mockResolvedValue([]);
    vi.mocked(countUnroutedJobs).mockReset().mockResolvedValue(0);
    vi.mocked(listPrintJobs).mockReset().mockResolvedValue([]);
    vi.mocked(hasPrintedJob).mockReset().mockResolvedValue(false);
    vi.mocked(hasStickerDesign).mockReset().mockResolvedValue(true);
    vi.mocked(countWaitingJobs).mockReset().mockResolvedValue(0);
    labelAccess.mockReset().mockResolvedValue(true);
  });

  it("warns above the other notices when labels are not included", async () => {
    labelAccess.mockResolvedValue(false);
    vi.mocked(countUnroutedJobs).mockResolvedValue(1);
    render(await DashboardPage());
    expect(labelAccess).toHaveBeenCalledWith("vendor-1");
    const [first] = screen.getAllByRole("note");
    expect(first).toHaveTextContent(
      /needs a paid plan or an active event pass/,
    );
    // Setting a printer up stays open to a vendor without a plan.
    expect(screen.getByRole("list")).toBeVisible();
  });

  it.each([true, null])(
    "shows no plan notice when access is %s",
    async (value) => {
      labelAccess.mockResolvedValue(value);
      render(await DashboardPage());
      expect(
        screen.queryByText(/needs a paid plan or an active event pass/),
      ).not.toBeInTheDocument();
    },
  );

  it("asks for waiting labels only at booths that are not online", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("offline"),
    ]);
    vi.mocked(countWaitingJobs).mockResolvedValue(2);
    render(await DashboardPage());
    expect(countWaitingJobs).toHaveBeenCalledWith({}, "vendor-1", ["loc-1"]);
    expect(screen.getByText(/2 labels waiting/)).toBeVisible();
  });

  it("hides the waiting notice when the booth is online", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("online"),
    ]);
    render(await DashboardPage());
    expect(countWaitingJobs).toHaveBeenCalledWith({}, "vendor-1", []);
    expect(screen.queryByText(/labels waiting/)).not.toBeInTheDocument();
  });

  it("counts the vendor's failed labels above the waiting notice", async () => {
    vi.mocked(countFailedJobs).mockResolvedValueOnce(2);
    vi.mocked(countWaitingJobs).mockResolvedValueOnce(1);
    render(await DashboardPage());
    expect(countFailedJobs).toHaveBeenCalledWith("vendor-1");
    const failed = screen.getByText(/2 labels did not print/);
    expect(
      failed.compareDocumentPosition(screen.getByText(/1 label is waiting/)),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows the signed-in account while no booth exists", async () => {
    render(await DashboardPage());
    expect(
      screen.getByText(
        "Signed in as vendor@example.com. Use the same account in QKit.",
      ),
    ).toBeVisible();
  });

  it("points a vendor with a printer but no design at the designer", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("online"),
    ]);
    vi.mocked(hasStickerDesign).mockResolvedValue(false);
    render(await DashboardPage());
    expect(
      screen.getByRole("link", { name: "Design your label" }),
    ).toHaveAttribute("href", "/dashboard/printers/designer?location=loc-1");
  });

  it("hides the design card once a label is designed or no printer exists", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("online"),
    ]);
    render(await DashboardPage());
    expect(screen.queryByText("Design your label")).toBeNull();
  });

  it("reports each booth's printer and its live state", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      {
        location: {
          id: "loc-1",
          label: "Kopitiam Cart",
          source_ref: "booth-1",
        },
        printer: {
          location_id: "loc-1",
          display_name: "Feie FP-N20H",
          connector: "vendor_cloud",
          catalog_id: "feie-fp-n20h",
          last_seen_at: new Date().toISOString(),
        },
        state: "online",
      },
      {
        location: {
          id: "loc-2",
          label: "Ice Cream Cart",
          source_ref: "booth-2",
        },
        printer: null,
        state: "not_set_up",
      },
    ]);

    render(await DashboardPage());

    expect(screen.getByText("Kopitiam Cart")).toBeInTheDocument();
    expect(screen.getByText("Feie FP-N20H")).toBeInTheDocument();
    expect(screen.getByText(/printer connected/i)).toBeInTheDocument();
    expect(screen.getByText("Ice Cream Cart")).toBeInTheDocument();
    expect(screen.getByText(/no printer yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/connected to qkit/i)).not.toBeInTheDocument();
  });

  it("reports a printer that has gone quiet as offline", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      {
        location: {
          id: "loc-1",
          label: "Kopitiam Cart",
          source_ref: "booth-1",
        },
        printer: {
          location_id: "loc-1",
          display_name: "Star mC-Label2",
          connector: "cloud_poll",
          catalog_id: "star-mc-label2",
          last_seen_at: "2026-01-01T16:30:00Z",
        },
        state: "offline",
      },
    ]);

    render(await DashboardPage());

    expect(screen.getByText(/offline since/i)).toBeInTheDocument();
  });

  it("shows the first-run steps when there are no active locations", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([]);
    render(await DashboardPage());
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText(/turn on printing for your booth/i)).toBeVisible();
    expect(
      screen.queryByText(/no booths have printing/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Booths" })).toBeNull();
  });

  it("marks the booth and printer steps done and keeps the panel until a label printed", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("online"),
    ]);
    render(await DashboardPage());
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("(done)");
    expect(items[1]).toHaveTextContent("(done)");
    expect(items[2]).toHaveTextContent("(next)");
  });

  it("hides the first-run panel when a label printed, even if no printed job is among the newest five", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("online"),
    ]);
    vi.mocked(listPrintJobs).mockResolvedValue([]);
    vi.mocked(hasPrintedJob).mockResolvedValue(true);
    render(await DashboardPage());
    expect(
      screen.queryByRole("heading", { name: /first label/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the eyebrow and no per-booth Design label link", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("online"),
    ]);
    render(await DashboardPage());
    expect(screen.getByText("Your booths")).toBeInTheDocument();
    expect(screen.queryByText("Design label")).toBeNull();
  });

  it("shows the offline hint with a link to Printers for an offline booth", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("offline"),
    ]);
    render(await DashboardPage());
    expect(screen.getByText(/has signal/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to Printers" }),
    ).toHaveAttribute("href", "/dashboard/printers");
    expect(screen.getByRole("link", { name: "Go to Printers" })).toHaveClass(
      "inline-block",
      "py-3",
    );
  });

  it("keeps the link to Printers for an offline dev-only printer", async () => {
    const offline = booth("offline");
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      {
        ...offline,
        printer: {
          ...offline.printer,
          connector: "cloud_poll",
          catalog_id: "virtual",
        },
      },
    ]);
    render(await DashboardPage());
    expect(screen.getByText("Check the printer is on.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Go to Printers" }),
    ).toHaveAttribute("href", "/dashboard/printers");
  });

  it("shows no offline hint for an online booth", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([
      booth("online"),
    ]);
    render(await DashboardPage());
    expect(screen.queryByText(/has signal/)).toBeNull();
  });

  it("hides the Your booths eyebrow when there are no booths", async () => {
    vi.mocked(listLocationPrinterSummaries).mockResolvedValue([]);
    render(await DashboardPage());
    expect(screen.queryByText("Your booths")).toBeNull();
  });

  it("shows the empty history state when there are no recent jobs", async () => {
    render(await DashboardPage());
    expect(screen.getByText("No labels yet.")).toBeInTheDocument();
  });

  it("hides the unrouted-jobs callout when the count is zero", async () => {
    vi.mocked(countUnroutedJobs).mockResolvedValue(0);
    render(await DashboardPage());
    expect(screen.queryByText(/needs a booth/i)).not.toBeInTheDocument();
  });

  it("shows the callout linking to filtered history when the count is positive", async () => {
    vi.mocked(countUnroutedJobs).mockResolvedValue(3);
    render(await DashboardPage());
    const link = screen.getByText(/needs a booth \(3\)/i);
    expect(link.closest("a")).toHaveAttribute(
      "href",
      "/dashboard/history?unrouted=1",
    );
  });

  it.each([
    [
      1,
      "Needs a booth (1) This order has no booth yet, so it did not print. Choose a booth for it. You only need to do this once for each booth: printkit remembers your choice for later orders.",
    ],
    [
      3,
      "Needs a booth (3) These orders have no booth yet, so they did not print. Choose a booth for each. You only need to do this once for each booth: printkit remembers your choice for later orders.",
    ],
  ])("agrees the callout with a count of %i", async (count, sentence) => {
    vi.mocked(countUnroutedJobs).mockResolvedValue(count);
    render(await DashboardPage());
    expect(
      screen.getByText(
        (_content, element) =>
          element?.tagName === "P" && element.textContent === sentence,
      ),
    ).toBeInTheDocument();
  });

  it("sweeps the vendor's jobs before reading anything", async () => {
    let finishSweep = () => {};
    vi.mocked(sweepVendorJobs).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSweep = resolve;
      }),
    );
    const page = DashboardPage();
    await new Promise((done) => setTimeout(done));
    expect(sweepVendorJobs).toHaveBeenLastCalledWith("vendor-1");
    expect(listPrintJobs).not.toHaveBeenCalled();
    expect(listLocationPrinterSummaries).not.toHaveBeenCalled();
    expect(countUnroutedJobs).not.toHaveBeenCalled();

    finishSweep();
    await page;
    expect(listPrintJobs).toHaveBeenCalledTimes(1);
  });
});
