// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("./actions", () => ({ sendTestReceipt: m.send }));

import { TestReceiptButton } from "./test-receipt-button";

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

const click = () =>
  userEvent.click(screen.getByRole("button", { name: "Print test receipt" }));

it("confirms both copies were sent", async () => {
  m.send.mockResolvedValue({ ok: true, offline: false });
  render(<TestReceiptButton locationId="loc-1" />);
  await click();
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("kitchen copy sent"),
  );
});

it("says the receipt is queued when the printer is offline", async () => {
  m.send.mockResolvedValue({ ok: true, offline: true });
  render(<TestReceiptButton locationId="loc-1" />);
  await click();
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("queued"),
  );
});

it("links the upgrade phrase when printing is blocked", async () => {
  m.send.mockResolvedValue({
    ok: false,
    error: "Needs a plan. Upgrade in your merqo account to print labels.",
    upgradeUrl: "https://www.merqo.io/dashboard",
  });
  render(<TestReceiptButton locationId="loc-1" />);
  await click();
  expect(
    await screen.findByRole("link", { name: "Upgrade in your merqo account" }),
  ).toHaveAttribute("href", "https://www.merqo.io/dashboard");
});

it("shows plain errors and a thrown action", async () => {
  m.send.mockResolvedValueOnce({ ok: false, error: "Could not send." });
  render(<TestReceiptButton locationId="loc-1" />);
  await click();
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Could not send."),
  );
  m.send.mockRejectedValueOnce(new Error("network"));
  await click();
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not send the test receipt. Please try again.",
    ),
  );
});

it("disables the button while the printer is offline", () => {
  render(<TestReceiptButton locationId="loc-1" offline />);
  expect(
    screen.getByRole("button", { name: "Print test receipt" }),
  ).toBeDisabled();
});
