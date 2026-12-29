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
import { getCatalogEntry } from "@/lib/printer-catalog";
import { BridgeSetup, CloudPollSetup, VendorCloudSetup } from "./setup-wizard";
const m = vi.hoisted(() => ({
  url: vi.fn(),
  register: vi.fn(),
  pair: vi.fn(),
  state: vi.fn(),
  test: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));
vi.mock("./actions", () => ({
  createPrinterUrl: m.url,
  registerBrandCloudPrinter: m.register,
  createBridgePairingCode: m.pair,
  readPrinterState: m.state,
}));
vi.mock("../actions", () => ({ sendTestPrint: m.test }));
vi.mock("sonner", () => ({ toast: { error: m.error, success: m.success } }));
function entry(id: string) {
  const result = getCatalogEntry(id);
  if (!result) throw new Error(`Missing catalog fixture ${id}`);
  return result;
}
beforeEach(() => {
  vi.resetAllMocks();
  m.state.mockResolvedValue("offline");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("retries address creation and reports clipboard outcomes", async () => {
  const user = userEvent.setup();
  m.state.mockResolvedValue("online");
  m.url
    .mockResolvedValueOnce({ ok: false, error: "Try again" })
    .mockResolvedValueOnce({
      ok: true,
      url: "https://test.invalid/printer/token",
    });
  render(
    <CloudPollSetup entry={entry("star-mc-label2")} locationId="location" />,
  );
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent(/^Connected\./),
  );
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  expect(m.error).toHaveBeenCalledWith("Try again");
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  expect(m.url).toHaveBeenLastCalledWith("location", "star-mc-label2");
  const write = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockRejectedValueOnce(new Error("denied"))
    .mockResolvedValueOnce(undefined);
  await user.pointer({
    keys: "[TouchA]",
    target: await screen.findByRole("button", { name: "Copy address" }),
  });
  await waitFor(() =>
    expect(m.error).toHaveBeenCalledWith("Could not copy the address"),
  );
  await user.pointer({
    keys: "[TouchA]",
    target: screen.getByRole("button", { name: "Copy address" }),
  });
  await waitFor(() => expect(m.success).toHaveBeenCalledWith("Address copied"));
  expect(write).toHaveBeenCalledWith("https://test.invalid/printer/token");
});
it("offers a new address after one is shown", async () => {
  const user = userEvent.setup();
  m.url
    .mockResolvedValueOnce({ ok: true, url: "https://test.invalid/one" })
    .mockResolvedValueOnce({ ok: true, url: "https://test.invalid/two" });
  render(
    <CloudPollSetup entry={entry("star-mc-label2")} locationId="location" />,
  );
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  await user.click(
    await screen.findByRole("button", { name: "Make a new address" }),
  );
  expect(screen.getByRole("alertdialog")).toHaveTextContent(/stops working/);
  expect(m.url).toHaveBeenCalledTimes(1);
  await user.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Make a new address",
    }),
  );
  expect(await screen.findByText("https://test.invalid/two")).toBeTruthy();
  expect(m.url).toHaveBeenCalledTimes(2);
});
it("keeps the old address when the new-address prompt is cancelled", async () => {
  const user = userEvent.setup();
  m.url.mockResolvedValueOnce({ ok: true, url: "https://test.invalid/one" });
  render(
    <CloudPollSetup entry={entry("star-mc-label2")} locationId="location" />,
  );
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  await user.click(
    await screen.findByRole("button", { name: "Make a new address" }),
  );
  await user.click(screen.getByRole("button", { name: "Keep the old one" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(m.url).toHaveBeenCalledTimes(1);
  expect(screen.getByText("https://test.invalid/one")).toBeTruthy();
});
it("moves focus into the new-address prompt and back on Escape or cancel", async () => {
  const user = userEvent.setup();
  m.url.mockResolvedValueOnce({ ok: true, url: "https://test.invalid/one" });
  render(
    <CloudPollSetup entry={entry("star-mc-label2")} locationId="location" />,
  );
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  const trigger = () =>
    screen.getByRole("button", { name: "Make a new address" });
  await user.click(
    await screen.findByRole("button", { name: "Make a new address" }),
  );
  expect(
    screen.getByRole("button", { name: "Keep the old one" }),
  ).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(trigger()).toHaveFocus();
  await user.click(trigger());
  await user.click(screen.getByRole("button", { name: "Keep the old one" }));
  expect(trigger()).toHaveFocus();
  m.url.mockResolvedValueOnce({ ok: true, url: "https://test.invalid/two" });
  await user.click(trigger());
  await user.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Make a new address",
    }),
  );
  expect(await screen.findByText("https://test.invalid/two")).toBeTruthy();
  expect(trigger()).toHaveFocus();
});
it.each(["feie-fp-n20w", "feie-fp-n20h"])(
  "registers %s, clears the temporary key, and never waits for it",
  async (id) => {
    const user = userEvent.setup();
    m.register.mockResolvedValue({ ok: true, state: "online" });
    render(<VendorCloudSetup entry={entry(id)} locationId="location" />);
    const advice =
      /Feie printers do not report here yet\. Print a test label from Printers to check\./;
    expect(screen.getByText(advice)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Add this printer" }),
    ).toBeDisabled();
    await user.type(screen.getByLabelText("Serial number"), " SN ");
    await user.type(screen.getByLabelText("Key"), " KEY ");
    await user.click(screen.getByRole("button", { name: "Add this printer" }));
    expect(m.register).toHaveBeenCalledWith("location", id, {
      sn: "SN",
      key: "KEY",
    });
    await waitFor(() => expect(screen.getByLabelText("Key")).toHaveValue(""));
    expect(m.success).toHaveBeenCalledWith("Printer added.");
    expect(screen.getByText(advice)).toBeVisible();
    expect(screen.queryByText(/Waiting for your printer|Connected/)).toBeNull();
    expect(m.state).not.toHaveBeenCalled();
  },
);
it("retains inputs on a rejected registration", async () => {
  const user = userEvent.setup();
  m.register.mockResolvedValue({ ok: false, error: "Wrong key" });
  render(
    <VendorCloudSetup entry={entry("feie-fp-n20w")} locationId="location" />,
  );
  await user.type(screen.getByLabelText("Serial number"), "SN");
  await user.type(screen.getByLabelText("Key"), "KEY");
  await user.click(screen.getByRole("button", { name: "Add this printer" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Wrong key");
  expect(screen.getByLabelText("Key")).toHaveValue("KEY");
});
it("offers an encoded Android bridge link and retries Pi pairing", async () => {
  const user = userEvent.setup();
  m.pair
    .mockResolvedValueOnce({ ok: false, error: "Try pairing again" })
    .mockResolvedValueOnce({ ok: true, code: "ABCD-EFGH" });
  render(<BridgeSetup locationId="location" boothRef="booth & one" />);
  await user.click(
    screen.getByRole("button", { name: "Android phone or laptop" }),
  );
  expect(
    screen.getByRole("link", { name: "Connect a Bluetooth printer" }),
  ).toHaveAttribute("href", "/dashboard/bridge?booth=booth%20%26%20one");
  await user.click(screen.getByRole("button", { name: "Raspberry Pi" }));
  await user.click(screen.getByRole("button", { name: "Show a pairing code" }));
  expect(m.error).toHaveBeenCalledWith("Try pairing again");
  await user.click(screen.getByRole("button", { name: "Show a pairing code" }));
  expect(await screen.findByText("ABCD-EFGH")).toBeInTheDocument();
  expect(m.pair).toHaveBeenCalledWith("location");
});
it.each(["address", "registration", "pairing"] as const)(
  "recovers from a rejected %s request",
  async (kind) => {
    const user = userEvent.setup();
    if (kind === "address") {
      m.url.mockRejectedValueOnce(new Error("offline"));
      render(
        <CloudPollSetup
          entry={entry("star-mc-label2")}
          locationId="location"
        />,
      );
    } else if (kind === "registration") {
      m.register.mockRejectedValueOnce(new Error("offline"));
      render(
        <VendorCloudSetup
          entry={entry("feie-fp-n20w")}
          locationId="location"
        />,
      );
      await user.type(screen.getByLabelText("Serial number"), "SN");
      await user.type(screen.getByLabelText("Key"), "KEY");
    } else {
      m.pair.mockRejectedValueOnce(new Error("offline"));
      render(<BridgeSetup locationId="location" boothRef="booth" />);
      await user.click(screen.getByRole("button", { name: "Raspberry Pi" }));
    }
    let label = "Show a pairing code";
    if (kind === "address") label = "Create the address";
    else if (kind === "registration") label = "Add this printer";
    await user.click(screen.getByRole("button", { name: label }));
    const failed = "Could not finish setup. Check the printer and try again.";
    await waitFor(() => {
      if (kind === "registration") {
        expect(screen.getByRole("alert")).toHaveTextContent(failed);
      } else {
        expect(m.error).toHaveBeenCalledWith(failed);
      }
    });
    expect(screen.getByRole("button", { name: label })).toBeEnabled();
  },
);

it("numbers the Bluetooth steps without a gap before a helper is chosen", () => {
  render(<BridgeSetup locationId="location" boothRef="booth" />);
  const numbers = screen
    .getAllByRole("listitem")
    .map((item) => item.querySelector("span")?.textContent);
  expect(numbers).toEqual(["1", "2", "3"]);
  expect(
    screen.getByText("Choose the helper device above first."),
  ).toBeVisible();
});

it("offers a test label once the printer is connected", async () => {
  const user = userEvent.setup();
  m.state.mockResolvedValue("online");
  m.test.mockResolvedValue({ ok: true, offline: false });
  render(
    <CloudPollSetup entry={entry("star-mc-label2")} locationId="location" />,
  );
  await user.click(
    await screen.findByRole("button", { name: "Print test label" }),
  );
  expect(m.test).toHaveBeenCalledWith("location");
  expect(await screen.findByText(/Test label sent/)).toBeInTheDocument();
});

it("hides the test label button until the printer connects", async () => {
  render(
    <CloudPollSetup entry={entry("star-mc-label2")} locationId="location" />,
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    /Waiting for your printer/,
  );
  expect(screen.queryByRole("button", { name: "Print test label" })).toBeNull();
});

it("offers a fresh pairing code and links to the Pi guide", async () => {
  const user = userEvent.setup();
  m.pair
    .mockResolvedValueOnce({ ok: true, code: "AAAA-1111" })
    .mockResolvedValueOnce({ ok: true, code: "BBBB-2222" });
  render(<BridgeSetup locationId="location" boothRef="booth" />);
  await user.click(screen.getByRole("button", { name: "Raspberry Pi" }));
  expect(
    screen.getByRole("link", { name: "Raspberry Pi steps in the guide" }),
  ).toHaveAttribute("href", "/guides/bluetooth-printers#pi");
  await user.click(screen.getByRole("button", { name: "Show a pairing code" }));
  expect(await screen.findByText("AAAA-1111")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Show a new code" }));
  expect(await screen.findByText("BBBB-2222")).toBeInTheDocument();
  expect(screen.queryByText("AAAA-1111")).toBeNull();
  expect(m.pair).toHaveBeenCalledTimes(2);
});
