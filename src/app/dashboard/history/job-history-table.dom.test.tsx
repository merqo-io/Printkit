// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import {
  render as rtlRender,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { JobHistoryTable } from "./job-history-table";
import { JobHistoryCards } from "./job-history-cards";
import type { PrintJob } from "@/lib/print-jobs-list";

const assignPrintLocationMock = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({
  reprintJob: vi.fn(),
  assignPrintLocation: (...args: unknown[]) => assignPrintLocationMock(...args),
}));

const JOB: PrintJob = {
  batch_id: null,
  location_ref: null,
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
  sent_at: "2026-08-22T10:00:02Z",
  requeued_at: null,
  driver_ref: null,
  failure_reason: null,
};

const UNROUTED_JOB: PrintJob = {
  ...JOB,
  id: "job-2",
  status: "queued",
  location_id: null,
  print_locations: null,
};

// jsdom applies no stylesheet, so the phone card list and the desktop table
// are both in the DOM. These tests target the table; cards have their own.
function render(ui: React.ReactElement) {
  const result = rtlRender(ui);
  result.container.querySelector('[data-testid="history-cards"]')?.remove();
  return result;
}

describe("JobHistoryTable", () => {
  it("renders a row per job with customer name, order number, and status", () => {
    render(<JobHistoryTable jobs={[JOB]} />);
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("0007")).toBeInTheDocument();
    expect(screen.getByText("Printed")).toBeInTheDocument();
  });

  it("renders the created timestamp pinned to Asia/Singapore, not the runtime timezone", () => {
    render(<JobHistoryTable jobs={[JOB]} />);
    // JOB.created_at is 2026-08-22T10:00:00Z, which is 6:00 pm in Singapore.
    // A locale-dependent `toLocaleString()` on a UTC-runtime server would
    // show 10:00 am instead.
    expect(screen.getByText("22 Aug 2026, 6:00 pm")).toBeInTheDocument();
  });

  it("shows an empty state when there are no jobs", () => {
    render(<JobHistoryTable jobs={[]} />);
    expect(screen.getByText("No labels yet.")).toBeInTheDocument();
    expect(
      screen.getByText("Each QKit order shows up here."),
    ).toBeInTheDocument();
  });

  it("renders a Reprint button for a failed job", () => {
    render(<JobHistoryTable jobs={[{ ...JOB, status: "failed" }]} />);
    expect(
      screen.getByRole("button", { name: /reprint/i }),
    ).toBeInTheDocument();
  });

  it("renders a Reprint button for an already-printed job (lost/peeled label)", () => {
    render(<JobHistoryTable jobs={[JOB]} />);
    expect(
      screen.getByRole("button", { name: /reprint/i }),
    ).toBeInTheDocument();
  });

  it("renders no Reprint button for a still-queued job (would race an in-flight print)", () => {
    render(<JobHistoryTable jobs={[{ ...JOB, status: "queued" }]} />);
    expect(
      screen.queryByRole("button", { name: /reprint/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the booth label for a routed job", () => {
    render(<JobHistoryTable jobs={[JOB]} />);
    expect(screen.getByText("Kopitiam Cart")).toBeInTheDocument();
  });

  it("shows Needs a booth for a job with no location_id", () => {
    render(<JobHistoryTable jobs={[UNROUTED_JOB]} />);
    expect(screen.getByText("Needs a booth")).toBeInTheDocument();
    expect(screen.queryByText(/unrouted/i)).not.toBeInTheDocument();
  });

  it.each([
    ["expired", /did not pick this label up within 30 minutes/i],
    ["printer_offline", /printer was offline/i],
    ["driver_error", /could not take this label/i],
    ["device_reported_error", /It may have printed/i],
    ["unrouted", /No booth matched this order/i],
    [null, /did not print\. Check the printer/i],
    ["something_new", /did not print\. Check the printer/i],
  ])("explains a failed job with reason %s in plain words", (reason, text) => {
    render(
      <JobHistoryTable
        jobs={[{ ...JOB, status: "failed", failure_reason: reason }]}
      />,
    );
    expect(screen.getByText(text)).toBeInTheDocument();
    if (reason) expect(screen.queryByText(reason)).not.toBeInTheDocument();
  });

  it("points a failed test print to Printers instead of Reprint", () => {
    render(
      <JobHistoryTable
        jobs={[
          {
            ...JOB,
            status: "failed",
            source_kit: "printkit-test",
            failure_reason: "expired",
          },
        ]}
      />,
    );
    expect(
      screen.getByText(/Send another test from Printers\./),
    ).toBeInTheDocument();
  });

  it("shows no failure line for a printed job", () => {
    render(<JobHistoryTable jobs={[JOB]} />);
    expect(screen.queryByText(/print again/i)).not.toBeInTheDocument();
  });

  it("shows no assign control for an unrouted job when there are no active locations", () => {
    render(<JobHistoryTable jobs={[UNROUTED_JOB]} locations={[]} />);
    expect(
      screen.queryByRole("button", { name: /assign/i }),
    ).not.toBeInTheDocument();
  });

  it("shows a one-click assign button for an unrouted job with exactly one active location", async () => {
    assignPrintLocationMock.mockResolvedValue({ ok: true });
    render(
      <JobHistoryTable
        jobs={[UNROUTED_JOB]}
        locations={[{ id: "loc-1", label: "Kopitiam Cart" }]}
      />,
    );
    const button = screen.getByRole("button", {
      name: "Assign to Kopitiam Cart",
    });
    fireEvent.click(button);
    await waitFor(() =>
      expect(assignPrintLocationMock).toHaveBeenCalledWith("job-2", "loc-1"),
    );
  });

  it("shows a select-and-confirm control for an unrouted job with 2+ active locations", async () => {
    assignPrintLocationMock.mockResolvedValue({ ok: true });
    render(
      <JobHistoryTable
        jobs={[UNROUTED_JOB]}
        locations={[
          { id: "loc-1", label: "Kopitiam Cart" },
          { id: "loc-2", label: "Ice Cream Cart" },
        ]}
      />,
    );
    // The Assign confirm button starts disabled until a booth is picked.
    const confirmButton = screen.getByRole("button", { name: "Assign" });
    expect(confirmButton).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: /assign to/i }),
    ).not.toBeInTheDocument();
  });

  it("calls assignPrintLocation with the chosen booth after select-and-confirm", async () => {
    assignPrintLocationMock.mockResolvedValue({ ok: true });
    render(
      <JobHistoryTable
        jobs={[UNROUTED_JOB]}
        locations={[
          { id: "loc-1", label: "Kopitiam Cart" },
          { id: "loc-2", label: "Ice Cream Cart" },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText("Ice Cream Cart"));
    fireEvent.click(screen.getByRole("button", { name: "Assign" }));
    await waitFor(() =>
      expect(assignPrintLocationMock).toHaveBeenCalledWith("job-2", "loc-2"),
    );
  });

  it("does not render an assign control for a routed job even with active locations", () => {
    render(
      <JobHistoryTable
        jobs={[JOB]}
        locations={[{ id: "loc-1", label: "Kopitiam Cart" }]}
      />,
    );
    expect(
      screen.queryByRole("button", { name: /assign/i }),
    ).not.toBeInTheDocument();
  });
});

it("does not offer assignment for unrouted terminal jobs", () => {
  render(
    <JobHistoryTable
      jobs={[{ ...UNROUTED_JOB, status: "printed" }]}
      locations={[{ id: "loc-1", label: "Booth" }]}
    />,
  );
  expect(
    screen.queryByRole("button", { name: /assign/i }),
  ).not.toBeInTheDocument();
});

describe("JobHistoryTable test prints", () => {
  it("labels a dashboard test label as a test print, not an order", () => {
    render(
      <JobHistoryTable
        jobs={[
          {
            ...JOB,
            source_kit: "printkit-test",
            payload: { customer_name: "Printer A", order_number: "TEST" },
          },
        ]}
      />,
    );
    expect(screen.getByText("Test print")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
    expect(screen.queryByText("Printer A")).toBeNull();
    expect(screen.queryByText("TEST")).toBeNull();
  });

  it("offers no Reprint for a test print, in the table or the cards", () => {
    const test = { ...JOB, source_kit: "printkit-test" };
    rtlRender(<JobHistoryTable jobs={[test]} />);
    expect(
      screen.queryByRole("button", { name: /reprint/i }),
    ).not.toBeInTheDocument();
  });
});

describe("JobHistoryCards", () => {
  it("renders a card with customer, mono order number, booth, status and time", () => {
    rtlRender(<JobHistoryCards jobs={[JOB]} locations={[]} />);
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("#0007")).toHaveClass("font-mono");
    expect(screen.getByText("Kopitiam Cart")).toBeInTheDocument();
    expect(screen.getByText("Printed")).toBeInTheDocument();
    expect(screen.getByText("22 Aug 2026, 6:00 pm")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /reprint/i }),
    ).toBeInTheDocument();
  });

  it("shows a plain failure line and Reprint for a failed label", () => {
    rtlRender(
      <JobHistoryCards
        jobs={[{ ...JOB, status: "failed", failure_reason: "expired" }]}
        locations={[]}
      />,
    );
    expect(
      screen.getByText(/did not pick this label up within 30 minutes/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /reprint/i }),
    ).toBeInTheDocument();
  });

  it("hides Reprint for test prints and still-queued labels", () => {
    rtlRender(
      <JobHistoryCards
        jobs={[
          { ...JOB, id: "a", source_kit: "printkit-test" },
          { ...JOB, id: "b", status: "queued" },
        ]}
        locations={[]}
      />,
    );
    expect(screen.getByText("Test print")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /reprint/i }),
    ).not.toBeInTheDocument();
  });

  it("offers booth assignment on an unrouted queued label", () => {
    rtlRender(
      <JobHistoryCards
        jobs={[UNROUTED_JOB]}
        locations={[{ id: "loc-1", label: "Kopitiam Cart" }]}
      />,
    );
    expect(screen.getByText("Needs a booth")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Assign to Kopitiam Cart" }),
    ).toBeInTheDocument();
  });
});
