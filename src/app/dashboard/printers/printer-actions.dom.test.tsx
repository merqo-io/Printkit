// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  remove: vi.fn(),
  test: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));
vi.mock("./actions", () => ({
  removePrinter: m.remove,
  sendTestPrint: m.test,
  sendTestReceipt: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, refresh: m.refresh }),
}));
vi.mock("sonner", () => ({ toast: { error: m.error, success: m.success } }));

import { PrinterActions } from "./printer-actions";

const props = {
  locationId: "loc-1",
  boothLabel: "Stall",
  catalogId: "star-mc-label2",
  connector: "cloud_poll",
};

async function pick(user: ReturnType<typeof userEvent.setup>, name: string) {
  if (name === "Remove printer") {
    await user.click(screen.getByRole("button", { name }));
    return;
  }
  await user.click(screen.getByRole("button", { name: "More" }));
  await user.click(await screen.findByRole("menuitem", { name }));
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("opens a modal dialog that says what happens, then cancels", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} />);
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await pick(user, "Remove printer");
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog).toHaveTextContent("This printer will stop receiving orders.");
  expect(dialog).toHaveTextContent(/30 minutes/);
  expect(
    within(dialog).getByRole("button", { name: "Remove printer" }),
  ).toBeVisible();
  expect(m.remove).not.toHaveBeenCalled();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(m.remove).not.toHaveBeenCalled();
});

it("removes the printer and refreshes the list", async () => {
  const user = userEvent.setup();
  m.remove.mockResolvedValue({ ok: true });
  render(<PrinterActions {...props} />);
  await pick(user, "Remove printer");
  await user.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Remove printer",
    }),
  );
  await waitFor(() => expect(m.refresh).toHaveBeenCalled());
  expect(m.remove).toHaveBeenCalledWith("loc-1");
});

it("sends the vendor to the picker after changing printer", async () => {
  const user = userEvent.setup();
  m.remove.mockResolvedValue({ ok: true });
  render(<PrinterActions {...props} />);
  await pick(user, "Use a different printer");
  await user.click(
    screen.getByRole("button", { name: "Remove and choose another" }),
  );
  await waitFor(() =>
    expect(m.push).toHaveBeenCalledWith(
      "/dashboard/printers/new?location=loc-1",
    ),
  );
});

it("moves focus into the dialog and closes the menu", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} />);
  await pick(user, "Remove printer");
  const dialog = await screen.findByRole("alertdialog");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  expect(dialog).toHaveAccessibleName(/Remove the printer from Stall/);
});

it("cancels on Escape and returns focus to the Remove button", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} />);
  await pick(user, "Remove printer");
  await screen.findByRole("alertdialog");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Remove printer" }),
    ).toHaveFocus(),
  );
  expect(m.remove).not.toHaveBeenCalled();
});

it("shows Removing… while the removal is pending", async () => {
  const user = userEvent.setup();
  m.remove.mockReturnValue(new Promise(() => {}));
  render(<PrinterActions {...props} />);
  await pick(user, "Remove printer");
  await user.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Remove printer",
    }),
  );
  expect(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Removing…",
    }),
  ).toBeDisabled();
});

it("keeps the printer and shows the error when removal fails", async () => {
  const user = userEvent.setup();
  m.remove.mockResolvedValue({ ok: false, error: "Nope" });
  render(<PrinterActions {...props} />);
  await pick(user, "Remove printer");
  await user.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Remove printer",
    }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("Nope");
  expect(screen.getByRole("alertdialog")).toBeVisible();
  expect(m.push).not.toHaveBeenCalled();
  expect(m.refresh).not.toHaveBeenCalled();
});

it("disables the test button while sending, then confirms", async () => {
  const user = userEvent.setup();
  let finish: (value: { ok: true; offline: boolean }) => void = () => {};
  m.test.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  render(<PrinterActions {...props} />);
  await user.click(screen.getByRole("button", { name: "Print test label" }));
  expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
  finish({ ok: true, offline: false });
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Test label sent. It should print in a few seconds.",
  );
  expect(m.test).toHaveBeenCalledWith("loc-1");
  expect(m.test).toHaveBeenCalledTimes(1);
});

it("says an offline printer will print when it is back online", async () => {
  const user = userEvent.setup();
  m.test.mockResolvedValue({ ok: true, offline: true });
  render(<PrinterActions {...props} />);
  await user.click(screen.getByRole("button", { name: "Print test label" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "It will print when the printer is back online.",
  );
});

it("shows the refusal or a failure of the test label", async () => {
  const user = userEvent.setup();
  m.test.mockResolvedValueOnce({ ok: false, error: "Wait a minute" });
  render(<PrinterActions {...props} />);
  await user.click(screen.getByRole("button", { name: "Print test label" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Wait a minute");
  m.test.mockRejectedValueOnce(new Error("network"));
  await user.click(screen.getByRole("button", { name: "Print test label" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not send the test label. Please try again.",
    ),
  );
});

it("disables the test button and says the printer is offline", () => {
  render(<PrinterActions {...props} offline />);
  expect(
    screen.getByRole("button", { name: "Print test label" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Print test label" }),
  ).toHaveAccessibleDescription(/back online/i);
});

it("puts the offline reason in an info tooltip beside the heading, not inline", () => {
  render(<PrinterActions {...props} offline />);
  const heading = screen.getByRole("heading", { name: "Test this printer" });
  const trigger = screen.getByRole("button", {
    name: "Why are tests unavailable?",
  });
  expect(heading.parentElement).toContainElement(trigger);
  const note = screen.getByText(/back online/i);
  expect(note).toHaveClass("sr-only");
  expect(note.id).not.toBe("");
  expect(
    screen.getByRole("button", { name: "Print test label" }),
  ).toHaveAttribute("aria-describedby", note.id);
});

it("shows no offline tooltip or note for an online printer", () => {
  render(<PrinterActions {...props} />);
  expect(
    screen.queryByRole("button", { name: "Why are tests unavailable?" }),
  ).toBeNull();
  expect(screen.queryByText(/back online/i)).toBeNull();
});

it("opens the More menu by keyboard, closes on Escape and returns focus", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} />);
  const trigger = screen.getByRole("button", { name: "More" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");

  trigger.focus();
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("menu")).toBeVisible();
  expect(trigger).toHaveAttribute("aria-expanded", "true");

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
});

it("shows Design label as a visible row link, not a menu item", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} />);
  expect(screen.getByRole("link", { name: "Design label" })).toHaveAttribute(
    "href",
    "/dashboard/printers/designer?location=loc-1",
  );
  await user.click(screen.getByRole("button", { name: "More" }));
  await screen.findByRole("menuitem", { name: "Use a different printer" });
  expect(screen.queryByRole("menuitem", { name: "Design label" })).toBeNull();
});

it("hides Design label for a vendor_cloud receipt printer", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} connector="vendor_cloud" />);
  await user.click(screen.getByRole("button", { name: "More" }));
  await screen.findByRole("menuitem", { name: "Use a different printer" });
  expect(screen.queryByRole("link", { name: "Design label" })).toBeNull();
});

it("keeps Remove printer as a visible row button, out of the More menu", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} />);
  expect(screen.getByRole("button", { name: "Remove printer" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "More" }));
  expect(
    await screen.findByRole("menuitem", { name: "Use a different printer" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("menuitem", { name: "View setup steps" }),
  ).toBeNull();
  expect(screen.queryByRole("menuitem", { name: "Remove printer" })).toBeNull();
});

it("opens the dialog from the visible Remove button and returns focus to it", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} />);
  const remove = screen.getByRole("button", { name: "Remove printer" });
  expect(remove).toBeVisible();
  expect(screen.queryByRole("menu")).toBeNull();
  await user.click(remove);
  const dialog = await screen.findByRole("alertdialog");
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  await waitFor(() => expect(remove).toHaveFocus());
});

it("returns focus to More after cancelling Use a different printer", async () => {
  const user = userEvent.setup();
  render(<PrinterActions {...props} />);
  await pick(user, "Use a different printer");
  await user.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Cancel",
    }),
  );
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "More" })).toHaveFocus(),
  );
});

it("offers only the label test on a label printer, described in a tooltip", () => {
  render(<PrinterActions {...props} />);
  expect(
    screen.getByRole("button", { name: "Print test label" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Print test receipt" }),
  ).toBeNull();
  expect(
    screen.getByRole("button", { name: 'What does "Print test label" mean?' }),
  ).toBeVisible();
  expect(screen.queryByText(/One sample sticker/)).toBeNull();
});

it("offers only the receipt test on a receipt printer", () => {
  render(
    <PrinterActions
      {...props}
      catalogId="feie-fp-n80wc"
      connector="vendor_cloud"
    />,
  );
  expect(
    screen.getByRole("button", { name: "Print test receipt" }),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Print test label" })).toBeNull();
  expect(
    screen.getByRole("button", {
      name: 'What does "Print test receipt" mean?',
    }),
  ).toBeVisible();
  expect(
    screen.queryByText(/customer receipt and the kitchen copy/),
  ).toBeNull();
});

it("offers both tests on the virtual printer", () => {
  render(<PrinterActions {...props} catalogId="virtual" />);
  expect(
    screen.getByRole("button", { name: "Print test label" }),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Print test receipt" }),
  ).toBeVisible();
});

it("explains the disabled tests once when the printer is offline", () => {
  render(<PrinterActions {...props} catalogId="virtual" offline />);
  expect(screen.getAllByText(/back online/)).toHaveLength(1);
  const note = screen.getByText(/back online/);
  expect(note).toHaveClass("sr-only");
  for (const name of ["Print test label", "Print test receipt"]) {
    const button = screen.getByRole("button", { name });
    expect(button).toBeDisabled();
    expect(button.getAttribute("aria-describedby")).toBe(note.id);
  }
});

it("puts a labelled remove icon in the header next to the headline", () => {
  render(<PrinterActions {...props} headline={<h2>Stall</h2>} />);
  const remove = screen.getByRole("button", { name: "Remove printer" });
  expect(remove).toHaveAttribute("title", "Remove printer");
  expect(remove.parentElement).toContainElement(
    screen.getByRole("heading", { name: "Stall" }),
  );
});

it("lays the actions out as an even two-column grid below md", () => {
  render(<PrinterActions {...props} />);
  const row = screen.getByRole("link", { name: "Design label" }).parentElement;
  expect(row).toHaveClass("grid", "grid-cols-2", "gap-2", "md:flex");
  for (const el of [
    screen.getByRole("link", { name: "Printer address" }),
    screen.getByRole("link", { name: "Design label" }),
    screen.getByRole("button", { name: "More" }),
  ]) {
    expect(el).toHaveClass("max-md:w-full");
  }
});

it("spans the last action across both columns when the count is odd", () => {
  const { unmount } = render(<PrinterActions {...props} />);
  expect(screen.getByRole("button", { name: "More" })).toHaveClass(
    "max-md:col-span-2",
  );
  unmount();
  render(
    <PrinterActions
      {...props}
      catalogId="feie-fp-n80wc"
      connector="vendor_cloud"
    />,
  );
  expect(screen.getByRole("button", { name: "More" })).not.toHaveClass(
    "max-md:col-span-2",
  );
});

it("lays the tests out as a two-column grid with the info button beside each", () => {
  render(
    <PrinterActions {...props} catalogId="virtual" connector="cloud_poll" />,
  );
  const cell = screen.getByRole("button", {
    name: "Print test label",
  }).parentElement!;
  expect(cell.parentElement).toHaveClass("grid", "grid-cols-2", "gap-2");
  expect(cell).not.toHaveClass("max-md:col-span-2");
  expect(cell.className).toContain("max-md:[&>button:first-child]:flex-1");
  expect(cell).toContainElement(
    screen.getByRole("button", { name: 'What does "Print test label" mean?' }),
  );
});

it("lets a lone test span both columns", () => {
  render(<PrinterActions {...props} />);
  expect(
    screen.getByRole("button", { name: "Print test label" }).parentElement,
  ).toHaveClass("max-md:col-span-2");
});

it("wraps each test cell so an outcome message sits under the button and info", async () => {
  const user = userEvent.setup();
  m.test.mockResolvedValue({ ok: true, offline: false });
  render(<PrinterActions {...props} />);
  const cell = screen.getByRole("button", {
    name: "Print test label",
  }).parentElement!;
  expect(cell).toHaveClass("flex-wrap", "gap-y-2");
  await user.click(screen.getByRole("button", { name: "Print test label" }));
  const note = await screen.findByRole("status");
  expect(cell).toContainElement(note);
  expect(note).toHaveClass("w-full", "order-last");
});
