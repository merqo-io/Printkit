// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const reprintAllMock = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("./actions", () => ({
  reprintAllFailed: () => reprintAllMock(),
}));
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

import { LABELS_UPGRADE_LINK_TEXT } from "@/lib/labels-upgrade";
import { ReprintAllButton } from "./reprint-all-button";

const BASE = {
  count: 3,
  remaining: 0,
  needBooth: 0,
  mayHavePrinted: false,
  offlineBooths: [] as string[],
};
const DUPLICATES = /may already have printed/;
const OFFLINE = /No printer is online/;
const OLDEST = /This prints the oldest/;
const LEFT_OUT = /left out/;

function open(props: Partial<typeof BASE> = {}) {
  render(<ReprintAllButton {...BASE} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Reprint all failed" }));
}
const confirm = () =>
  fireEvent.click(screen.getByRole("button", { name: "Reprint 3 labels" }));

beforeEach(() => {
  reprintAllMock.mockReset().mockResolvedValue({
    success: true,
    requeued: 3,
    needBooth: 0,
    remaining: 0,
  });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe("ReprintAllButton", () => {
  it("renders nothing with nothing eligible", () => {
    const { container } = render(
      <ReprintAllButton {...BASE} count={0} needBooth={2} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("asks first, with only the base text", () => {
    open();
    expect(screen.getByText("Reprint 3 failed labels?")).toBeInTheDocument();
    expect(screen.getByText(/original order/)).toBeInTheDocument();
    for (const text of [DUPLICATES, OFFLINE, OLDEST, LEFT_OUT]) {
      expect(screen.queryByText(text)).not.toBeInTheDocument();
    }
    expect(reprintAllMock).not.toHaveBeenCalled();
  });

  it("uses the singular for one label", () => {
    open({ count: 1, needBooth: 1 });
    expect(screen.getByText("Reprint 1 failed label?")).toBeInTheDocument();
    expect(
      screen.getByText("1 label left out because it needs a booth."),
    ).toBeInTheDocument();
  });

  it("warns about duplicates", () => {
    open({ mayHavePrinted: true });
    expect(screen.getByText(DUPLICATES)).toBeInTheDocument();
  });

  it("names offline booths and when waiting labels are dropped", () => {
    open({ offlineBooths: ["Cart A", "Cart B"] });
    expect(screen.getByText(OFFLINE)).toHaveTextContent(
      "No printer is online at Cart A, Cart B. Labels that wait over 30 minutes are dropped.",
    );
  });

  it("says the oldest go first and how many need a booth", () => {
    open({ remaining: 5, needBooth: 2 });
    expect(screen.getByText(OLDEST)).toHaveTextContent("oldest 3 first");
    expect(
      screen.getByText("2 labels left out because they need a booth."),
    ).toBeInTheDocument();
  });

  it.each([
    [
      { requeued: 3, needBooth: 0, remaining: 0 },
      "3 labels queued for reprint.",
    ],
    [
      { requeued: 1, needBooth: 2, remaining: 4 },
      "1 label queued for reprint. 2 labels left out because they need a booth. 4 more still to reprint.",
    ],
    [{ requeued: 0, needBooth: 0, remaining: 0 }, "No labels were reprinted."],
  ])("reports the result %o", async (result, message) => {
    reprintAllMock.mockResolvedValue({ success: true, ...result });
    open();
    confirm();
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith(message));
  });

  it("is disabled and says so until the request ends", async () => {
    let finish: (result: unknown) => void = () => {};
    reprintAllMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    open();
    confirm();
    expect(
      await screen.findByRole("button", { name: "Reprinting…" }),
    ).toBeDisabled();
    finish({ success: true, requeued: 3, needBooth: 0, remaining: 0 });
    expect(
      await screen.findByRole("button", { name: "Reprint all failed" }),
    ).toBeEnabled();
  });

  it("shows the upgrade link when labels are not included", async () => {
    reprintAllMock.mockResolvedValue({
      success: false,
      error: `Labels are off. ${LABELS_UPGRADE_LINK_TEXT}.`,
      upgradeUrl: "https://merqo.io/upgrade",
    });
    open();
    confirm();
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    render(toastError.mock.calls[0][0]);
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "https://merqo.io/upgrade",
    );
  });

  it("shows the action's error", async () => {
    reprintAllMock.mockResolvedValue({ success: false, error: "nope" });
    open();
    confirm();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("nope"));
  });

  it("handles a rejected request", async () => {
    reprintAllMock.mockRejectedValue(new Error("offline"));
    open();
    confirm();
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        "Could not reprint the labels. Please try again.",
      ),
    );
  });
});
