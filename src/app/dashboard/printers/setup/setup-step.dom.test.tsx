// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { WaitingForPrinter } from "./setup-step";
import {
  BridgeContext,
  type BridgeContextValue,
} from "../../bridge/bridge-context";

const readPrinterStateMock = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({
  readPrinterState: (...args: unknown[]) => readPrinterStateMock(...args),
}));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
const checkSessionMock = vi.hoisted(() => vi.fn());
vi.mock("../../bridge/bridge-helpers", () => ({
  checkSession: (...args: unknown[]) => checkSessionMock(...args),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  readPrinterStateMock.mockReset();
  checkSessionMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("WaitingForPrinter", () => {
  it("stops polling once the printer is online", async () => {
    readPrinterStateMock.mockResolvedValue("online");
    render(<WaitingForPrinter locationId="loc-1" />);
    await act(async () => vi.advanceTimersByTimeAsync(4100));
    expect(screen.getByRole("status")).toHaveTextContent(/^Connected\./);
    const callsWhenOnline = readPrinterStateMock.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(readPrinterStateMock).toHaveBeenCalledTimes(callsWhenOnline);
  });

  it("links back to printers and to the designer once connected", async () => {
    readPrinterStateMock.mockResolvedValue("online");
    render(<WaitingForPrinter locationId="loc 1" />);
    await act(async () => vi.advanceTimersByTimeAsync(4100));
    expect(
      await screen.findByRole("link", { name: "Back to printers" }),
    ).toHaveAttribute("href", "/dashboard/printers");
    expect(screen.getByRole("link", { name: "Design label" })).toHaveAttribute(
      "href",
      "/dashboard/printers/designer?location=loc%201",
    );
  });

  it("keeps polling while the printer is offline", async () => {
    readPrinterStateMock.mockResolvedValue("offline");
    render(<WaitingForPrinter locationId="loc-1" />);
    await act(async () => vi.advanceTimersByTimeAsync(12_100));
    expect(readPrinterStateMock.mock.calls.length).toBeGreaterThan(2);
  });

  const status = () => screen.getByRole("status");
  const advance = (ms: number) =>
    act(async () => vi.advanceTimersByTimeAsync(ms));

  it.each([
    ["cloud_poll", /same Wi-Fi/],
    ["bridge", /press Connect\s+printer/],
  ] as const)(
    "adds %s advice after two minutes and keeps polling",
    async (connector, advice) => {
      readPrinterStateMock.mockResolvedValue("offline");
      render(<WaitingForPrinter locationId="loc-1" connector={connector} />);
      await advance(100_000);
      expect(screen.queryByText("Still not connected")).toBeNull();

      await advance(21_000);
      expect(screen.getByText("Still not connected")).toBeVisible();
      expect(screen.getByText(advice)).toBeVisible();
      expect(status()).toHaveTextContent(/Waiting for your printer/);

      const calls = readPrinterStateMock.mock.calls.length;
      await advance(8100);
      expect(readPrinterStateMock.mock.calls.length).toBeGreaterThan(calls);
    },
  );

  it("links a Pi owner to the guide", async () => {
    readPrinterStateMock.mockResolvedValue("offline");
    render(<WaitingForPrinter locationId="loc-1" connector="bridge" />);
    await advance(121_000);
    expect(screen.getByRole("link", { name: "guide" })).toHaveAttribute(
      "href",
      "/guides/bluetooth-printers#pi",
    );
  });

  it("drops the advice once the printer connects", async () => {
    readPrinterStateMock.mockResolvedValue("offline");
    render(<WaitingForPrinter locationId="loc-1" />);
    await advance(121_000);
    readPrinterStateMock.mockResolvedValue("online");
    await advance(4100);
    expect(screen.queryByText("Still not connected")).toBeNull();
  });

  it("says so after three failed reads and recovers on the next success", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    readPrinterStateMock.mockRejectedValue(new Error("offline"));
    render(<WaitingForPrinter locationId="loc-1" />);
    await vi.waitFor(() =>
      expect(readPrinterStateMock).toHaveBeenCalledTimes(1),
    );
    await advance(4000);
    expect(readPrinterStateMock).toHaveBeenCalledTimes(2);
    expect(status()).toHaveTextContent(/Waiting for your printer/);
    await advance(4000);
    expect(status()).toHaveTextContent(
      "Could not check the printer. Check your internet connection.",
    );

    readPrinterStateMock.mockResolvedValue("offline");
    await advance(4000);
    expect(status()).toHaveTextContent(/Waiting for your printer/);
  });

  it("gives no advice while nothing could connect yet", async () => {
    readPrinterStateMock.mockResolvedValue("offline");
    render(<WaitingForPrinter locationId="loc-1" timed={false} />);
    await advance(200_000);
    expect(screen.queryByText("Still not connected")).toBeNull();
  });

  const connectedTab = (
    <BridgeContext.Provider
      value={{ state: "connected", paused: true } as BridgeContextValue}
    >
      <WaitingForPrinter locationId="loc-1" />
    </BridgeContext.Provider>
  );

  it("reads with a printer connected once the session is confirmed", async () => {
    checkSessionMock.mockResolvedValue("ok");
    readPrinterStateMock.mockResolvedValue("online");
    render(connectedTab);
    await advance(4100);
    expect(checkSessionMock).toHaveBeenCalledWith({ gate: true });
    expect(status()).toHaveTextContent(/^Connected\./);
  });

  it.each(["signed-out", "unknown"])(
    "never reads with a printer connected when the session is %s",
    async (session) => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      checkSessionMock.mockResolvedValue(session);
      render(connectedTab);
      await advance(8100);
      expect(checkSessionMock.mock.calls.length).toBeGreaterThanOrEqual(3);
      expect(readPrinterStateMock).not.toHaveBeenCalled();
      expect(status()).toHaveTextContent(
        "Could not check the printer. Check your internet connection.",
      );
    },
  );

  it("does not probe the session without a connected printer", async () => {
    readPrinterStateMock.mockResolvedValue("offline");
    render(<WaitingForPrinter locationId="loc-1" />);
    await advance(8100);
    expect(readPrinterStateMock).toHaveBeenCalled();
    expect(checkSessionMock).not.toHaveBeenCalled();
  });
});
