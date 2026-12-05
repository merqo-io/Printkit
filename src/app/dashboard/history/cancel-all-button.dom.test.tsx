// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const cancelAllMock = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("./actions", () => ({
  cancelAllQueuedJobs: (...args: unknown[]) => cancelAllMock(...args),
}));
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

import { CancelAllButton } from "./cancel-all-button";

beforeEach(() => {
  cancelAllMock.mockReset().mockResolvedValue({
    success: true,
    cancelled: 3,
    skipped: 0,
  });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe("CancelAllButton", () => {
  it("renders nothing without queued jobs", () => {
    const { container } = render(<CancelAllButton count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("asks first and states the count", () => {
    render(<CancelAllButton count={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel all queued" }));
    expect(screen.getByText("Cancel 3 waiting labels?")).toBeInTheDocument();
    expect(cancelAllMock).not.toHaveBeenCalled();
  });

  it("uses the singular for one label", () => {
    render(<CancelAllButton count={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel all queued" }));
    expect(screen.getByText("Cancel 1 waiting label?")).toBeInTheDocument();
  });

  it("cancels after confirming and reports the count", async () => {
    render(<CancelAllButton count={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel all queued" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel 3 labels" }));
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith("3 labels cancelled."),
    );
    expect(cancelAllMock).toHaveBeenCalledTimes(1);
  });

  it("mentions labels that were already sent", async () => {
    cancelAllMock.mockResolvedValue({
      success: true,
      cancelled: 3,
      skipped: 1,
    });
    render(<CancelAllButton count={4} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel all queued" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel 4 labels" }));
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith("3 cancelled, 1 already sent."),
    );
  });

  it("keeps the labels when the vendor backs out", () => {
    render(<CancelAllButton count={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel all queued" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep them" }));
    expect(cancelAllMock).not.toHaveBeenCalled();
  });
});
