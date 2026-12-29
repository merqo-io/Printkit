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
import { connectPrinter } from "@/lib/niimbot-print";
import { BridgeProvider, useBridge } from "../../bridge/bridge-provider";
import { BridgeContext } from "../../bridge/bridge-context";
import { BridgeSetup, CloudPollSetup, VendorCloudSetup } from "./setup-wizard";
import type { Replacing } from "./replace-confirm";

const m = vi.hoisted(() => ({
  url: vi.fn(),
  register: vi.fn(),
  pair: vi.fn(),
  state: vi.fn(),
  ensure: vi.fn(),
  forget: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));
vi.mock("./actions", () => ({
  createPrinterUrl: m.url,
  registerBrandCloudPrinter: m.register,
  createBridgePairingCode: m.pair,
  readPrinterState: m.state,
}));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: m.error, success: m.success } }));
vi.mock("@/lib/bluetooth-support", () => ({
  getBluetoothSupport: () => "supported",
}));
vi.mock("@/lib/niimbot-print", () => ({
  connectPrinter: vi.fn(),
  printLabel: vi.fn(),
  disconnectPrinter: vi.fn(async () => {}),
  onPrinterDisconnect: vi.fn(() => () => {}),
}));
vi.mock("../../bridge/bridge-helpers", () => ({
  checkSession: async () => "ok",
  readLastBooth: () => null,
  writeLastBooth: vi.fn(),
}));
vi.mock("../../bridge/use-job-delivery", () => ({ useJobDelivery: vi.fn() }));
vi.mock("../../bridge/actions", () => ({
  ensureBridgePrinter: m.ensure,
  logBridgeEvent: vi.fn(async () => {}),
  claimBridgeJob: vi.fn(async () => ({ ok: false, reason: "empty" })),
  bridgeHeartbeat: vi.fn(async () => "ok"),
  reportPrintResult: vi.fn(),
}));

const replacing: Replacing = {
  id: "old-1",
  name: "Feie FP-N20H",
  connector: "vendor_cloud",
  boothLabel: "Stall",
};
const fromBluetooth = { ...replacing, connector: "bridge" };

function entry(id: string) {
  const found = getCatalogEntry(id);
  if (!found) throw new Error(id);
  return found;
}

function withForget(ui: React.ReactElement) {
  function Stub() {
    const value = useBridge();
    return (
      <BridgeContext.Provider value={{ ...value, forget: m.forget }}>
        {ui}
      </BridgeContext.Provider>
    );
  }
  return render(<Stub />);
}

async function answer(
  user: ReturnType<typeof userEvent.setup>,
  name: "Replace printer" | "Keep current printer",
) {
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog).toHaveAccessibleName("Replace the printer for Stall?");
  expect(dialog).toHaveTextContent(
    "Feie FP-N20H stops receiving orders now. Waiting labels stay and print on the new one if it connects within 30 minutes.",
  );
  await user.click(within(dialog).getByRole("button", { name }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
}

beforeEach(() => {
  vi.clearAllMocks();
  m.state.mockResolvedValue("online");
  vi.mocked(connectPrinter).mockResolvedValue({ deviceName: "B1" } as never);
  m.ensure.mockResolvedValue({ success: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(cleanup);

it("asks before making an address, and only once", async () => {
  const user = userEvent.setup();
  m.url.mockResolvedValue({ ok: true, url: "https://test.invalid/t" });
  withForget(
    <CloudPollSetup
      entry={entry("star-mc-label2")}
      locationId="loc-1"
      replacing={replacing}
    />,
  );
  // The old printer is online and must not read as the new one.
  expect(m.state).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  await answer(user, "Keep current printer");
  expect(m.url).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  await answer(user, "Replace printer");
  expect(m.url).toHaveBeenCalledWith("loc-1", "star-mc-label2", "old-1");
  expect(await screen.findByText("https://test.invalid/t")).toBeVisible();
  expect(m.forget).not.toHaveBeenCalled();
});

it("tries again without a dialog once the old printer is gone", async () => {
  const user = userEvent.setup();
  m.url
    .mockResolvedValueOnce({ ok: false, error: "Not saved", removed: true })
    .mockResolvedValueOnce({ ok: true, url: "https://test.invalid/t" });
  withForget(
    <CloudPollSetup
      entry={entry("star-mc-label2")}
      locationId="loc-1"
      replacing={fromBluetooth}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  await user.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Replace printer",
    }),
  );
  await waitFor(() => expect(m.error).toHaveBeenCalledWith("Not saved"));
  expect(m.forget).toHaveBeenCalledExactlyOnceWith("loc-1");
  await user.click(screen.getByRole("button", { name: "Create the address" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(m.url).toHaveBeenLastCalledWith("loc-1", "star-mc-label2");
  expect(m.forget).toHaveBeenCalledTimes(1);
});

it("asks before adding a Feie printer", async () => {
  const user = userEvent.setup();
  m.register.mockResolvedValue({ ok: true, state: "online" });
  withForget(
    <VendorCloudSetup
      entry={entry("feie-fp-n80wc")}
      locationId="loc-1"
      replacing={replacing}
    />,
  );
  await user.type(screen.getByLabelText("Serial number"), "SN");
  await user.type(screen.getByLabelText("Key"), "K");
  const add = screen.getByRole("button", { name: "Add this printer" });
  await user.click(add);
  await answer(user, "Keep current printer");
  expect(m.register).not.toHaveBeenCalled();
  await user.click(add);
  await answer(user, "Replace printer");
  expect(m.register).toHaveBeenCalledWith(
    "loc-1",
    "feie-fp-n80wc",
    { sn: "SN", key: "K" },
    "old-1",
  );
});

async function openBridge(
  user: ReturnType<typeof userEvent.setup>,
  kind: RegExp,
) {
  render(
    <BridgeProvider vendorId="v">
      <BridgeSetup locationId="loc-1" boothRef="b" replacing={replacing} />
    </BridgeProvider>,
  );
  await user.click(screen.getByRole("button", { name: kind }));
}

it("asks before showing a pairing code", async () => {
  const user = userEvent.setup();
  m.pair.mockResolvedValue({ ok: true, code: "ABCD-1234" });
  await openBridge(user, /Raspberry Pi/);
  await user.click(screen.getByRole("button", { name: "Show a pairing code" }));
  await answer(user, "Replace printer");
  expect(m.pair).toHaveBeenCalledWith("loc-1", "old-1");
  expect(await screen.findByText("ABCD-1234")).toBeVisible();
});

const bluetooth = () =>
  screen.getByRole("button", { name: "Connect a Bluetooth printer" });

it("replaces by Bluetooth only once a device is connected", async () => {
  const user = userEvent.setup();
  vi.mocked(connectPrinter).mockRejectedValueOnce(new Error("cancelled"));
  await openBridge(user, /Android/);
  await user.click(bluetooth());
  expect(connectPrinter).not.toHaveBeenCalled();
  await answer(user, "Replace printer");
  await waitFor(() =>
    expect(m.error).toHaveBeenCalledWith("Could not pair with the printer."),
  );
  // A cancelled chooser costs nothing, and the next attempt asks again.
  expect(m.ensure).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  await user.click(bluetooth());
  await answer(user, "Replace printer");
  await waitFor(() => expect(screen.getByText("Connected")).toBeVisible());
  expect(m.ensure).toHaveBeenCalledExactlyOnceWith("loc-1", {
    createIfMissing: true,
    replacePrinterId: "old-1",
  });
});

it("passes the confirmed id to a dry run", async () => {
  const user = userEvent.setup();
  function DryRun() {
    const { connectDryRun } = useBridge();
    return (
      <button onClick={() => connectDryRun("loc-1", "Stall", "old-1")}>
        go
      </button>
    );
  }
  render(
    <BridgeProvider vendorId="v">
      <DryRun />
    </BridgeProvider>,
  );
  await user.click(screen.getByRole("button", { name: "go" }));
  await waitFor(() =>
    expect(m.ensure).toHaveBeenCalledWith("loc-1", {
      replacePrinterId: "old-1",
    }),
  );
});

it.each([
  [
    "address",
    "Create the address",
    () => (
      <CloudPollSetup
        entry={entry("star-mc-label2")}
        locationId="loc-1"
        replacing={replacing}
      />
    ),
  ],
  [
    "Feie",
    "Add this printer",
    () => (
      <VendorCloudSetup
        entry={entry("feie-fp-n80wc")}
        locationId="loc-1"
        replacing={replacing}
      />
    ),
  ],
  [
    "pairing code",
    "Show a pairing code",
    () => <BridgeSetup locationId="loc-1" boothRef="b" replacing={replacing} />,
  ],
  [
    "Bluetooth",
    "Connect a Bluetooth printer",
    () => <BridgeSetup locationId="loc-1" boothRef="b" replacing={replacing} />,
  ],
])(
  "returns focus to the %s button on cancel and Escape",
  async (kind, name, ui) => {
    const user = userEvent.setup();
    render(<BridgeProvider vendorId="v">{ui()}</BridgeProvider>);
    if (kind === "Feie") {
      await user.type(screen.getByLabelText("Serial number"), "SN");
      await user.type(screen.getByLabelText("Key"), "K");
    }
    if (kind === "pairing code") {
      await user.click(screen.getByRole("button", { name: /Raspberry Pi/ }));
    }
    if (kind === "Bluetooth") {
      await user.click(screen.getByRole("button", { name: /Android/ }));
    }
    const opener = screen.getByRole("button", { name });

    await user.click(opener);
    await answer(user, "Keep current printer");
    await waitFor(() => expect(opener).toHaveFocus());

    await user.click(opener);
    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  },
);
