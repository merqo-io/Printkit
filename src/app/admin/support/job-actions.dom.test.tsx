// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const { reprintJobAction, cancelJobAction } = vi.hoisted(() => ({
  reprintJobAction: vi.fn(),
  cancelJobAction: vi.fn(),
}));
vi.mock("./actions", () => ({ reprintJobAction, cancelJobAction }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

import { JobActions } from "./job-actions";

const DUPLICATE = /can make a duplicate/;
const show = (
  status: string,
  failureReason: string | null = null,
  order: string | null = null,
) =>
  render(
    <JobActions
      jobId="j1"
      order={order}
      status={status}
      failureReason={failureReason}
    />,
  );
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  reprintJobAction.mockResolvedValue({ success: true });
  cancelJobAction.mockResolvedValue({ success: true });
});

describe("support job actions", () => {
  it.each([
    ["failed", "Reprint print job", reprintJobAction],
    ["queued", "Cancel print job", cancelJobAction],
  ])("asks for a reason on a %s job", async (status, name, action) => {
    show(status);
    fireEvent.click(button(name));
    expect(button(name)).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Paper jam" },
    });
    fireEvent.click(button(name));
    await waitFor(() => expect(action).toHaveBeenCalledWith("j1", "Paper jam"));
  });

  it.each([
    ["failed", "Reprint print job", "#001", "Reprint order #001?"],
    ["failed", "Reprint print job", null, "Reprint this print job?"],
    ["queued", "Cancel print job", "#001", "Cancel printing for order #001?"],
    ["queued", "Cancel print job", null, "Cancel this print job?"],
  ])("titles a %s job's dialog by its order", (status, name, order, title) => {
    show(status, null, order);
    fireEvent.click(button(name!));
    expect(screen.getByRole("heading", { name: title! })).toBeInTheDocument();
  });

  it.each(["device_reported_error", "driver_error"])(
    "warns of a duplicate after %s",
    (reason) => {
      show("failed", reason);
      fireEvent.click(button("Reprint print job"));
      expect(screen.getByText(DUPLICATE)).toBeInTheDocument();
    },
  );

  it.each(["expired", "printer_offline"])(
    "does not warn of a duplicate after %s",
    (reason) => {
      show("failed", reason);
      fireEvent.click(button("Reprint print job"));
      expect(screen.queryByText(DUPLICATE)).not.toBeInTheDocument();
    },
  );

  it("gives a sent job no button and says why", () => {
    show("sent");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/it may have printed/)).toBeInTheDocument();
  });
});
