// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const cancelQueuedJobMock = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("./actions", () => ({
  cancelQueuedJob: (...args: unknown[]) => cancelQueuedJobMock(...args),
}));
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

import { CancelJobButton } from "./cancel-job-button";

beforeEach(() => {
  cancelQueuedJobMock.mockReset().mockResolvedValue({ success: true });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe("CancelJobButton", () => {
  it("cancels the job and confirms with a toast", async () => {
    render(<CancelJobButton jobId="job-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(cancelQueuedJobMock).toHaveBeenCalledWith("job-1");
  });

  it("shows the refusal when the job was already sent", async () => {
    cancelQueuedJobMock.mockResolvedValue({
      success: false,
      error: "This label was already sent to the printer",
    });
    render(<CancelJobButton jobId="job-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "This label was already sent to the printer",
      ),
    );
  });

  it("recovers when the action throws", async () => {
    cancelQueuedJobMock.mockRejectedValue(new Error("boom"));
    render(<CancelJobButton jobId="job-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("has a 44px tap target class", () => {
    render(<CancelJobButton jobId="job-1" />);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveClass(
      "min-h-11",
    );
  });
});
