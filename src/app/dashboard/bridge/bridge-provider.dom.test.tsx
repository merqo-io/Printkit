// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  within,
} from "@testing-library/react";
import { toast } from "sonner";

vi.mock("@/lib/bluetooth-support", () => ({
  getBluetoothSupport: vi.fn().mockReturnValue("supported"),
}));
vi.mock("./use-job-delivery", () => ({ useJobDelivery: vi.fn() }));
vi.mock("@/lib/niimbot-print", () => ({
  connectPrinter: vi.fn().mockResolvedValue({ deviceName: "B1" }),
  printLabel: vi.fn().mockResolvedValue(undefined),
  disconnectPrinter: vi.fn().mockResolvedValue(undefined),
  onPrinterDisconnect: vi.fn().mockReturnValue(() => {}),
}));
vi.mock("@/lib/label-image", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/label-image")>()),
  fetchLabelCanvas: vi.fn(),
  fetchSampleLabelCanvas: vi.fn(),
}));
vi.mock("./actions", () => ({
  reportPrintResult: vi.fn().mockResolvedValue({ success: true }),
  logBridgeEvent: vi.fn().mockResolvedValue({ success: true }),
  claimBridgeJob: vi.fn(),
  bridgeHeartbeat: vi.fn().mockResolvedValue("ok"),
  ensureBridgePrinter: vi.fn().mockResolvedValue({ success: true }),
}));

import { getBluetoothSupport } from "@/lib/bluetooth-support";
import {
  connectPrinter,
  printLabel,
  disconnectPrinter,
  onPrinterDisconnect,
} from "@/lib/niimbot-print";
import { fetchLabelCanvas, fetchSampleLabelCanvas } from "@/lib/label-image";
import {
  reportPrintResult,
  logBridgeEvent,
  claimBridgeJob,
  bridgeHeartbeat,
  ensureBridgePrinter,
} from "./actions";
import { useJobDelivery } from "./use-job-delivery";
import { BridgeProvider, useBridge } from "./bridge-provider";
import { BridgePanel } from "./bridge-panel";
import { BridgeConnect } from "./bridge-connect";
import { BridgeHeaderStatus } from "./bridge-header-status";

function Tree({ locationId = "loc-1" }: { locationId?: string }) {
  return (
    <BridgeProvider vendorId="vendor-1">
      <BridgeHeaderStatus />
      <BridgePanel locationId={locationId} label="Booth One" />
    </BridgeProvider>
  );
}

function renderPanel() {
  return render(<Tree />);
}

const ATTEMPT = "2026-10-08T00:00:00.123456+00:00";

function deliveredJob(): () => void {
  const call = vi.mocked(useJobDelivery).mock.calls.at(-1);
  if (!call) throw new Error("useJobDelivery was never called");
  return call[2];
}

// The server's queue: the next claim finds this job, the one after finds none.
function queueJob(jobId = "job-1") {
  vi.mocked(claimBridgeJob).mockResolvedValueOnce({
    ok: true,
    jobId,
    sentAt: ATTEMPT,
  });
  deliveredJob()();
}

async function connectPrinterUi() {
  renderPanel();
  fireEvent.click(screen.getByRole("button", { name: /^connect printer$/i }));
  await waitFor(() => {
    expect(screen.getByText("Connected")).toBeInTheDocument();
  });
  await waitFor(() => expect(claimBridgeJob).toHaveBeenCalledWith("loc-1"));
  await act(async () => {});
}

describe("BridgeProvider with BridgePanel", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 204 }));
    vi.mocked(getBluetoothSupport).mockReturnValue("supported");
    window.localStorage.clear();
    vi.mocked(disconnectPrinter).mockReset().mockResolvedValue(undefined);
    vi.mocked(onPrinterDisconnect)
      .mockReset()
      .mockReturnValue(() => {});
    vi.mocked(connectPrinter).mockReset();
    vi.mocked(connectPrinter).mockResolvedValue({ deviceName: "B1" } as never);
    vi.mocked(printLabel).mockReset();
    vi.mocked(printLabel).mockResolvedValue(undefined);
    vi.mocked(fetchLabelCanvas).mockReset();
    vi.mocked(fetchLabelCanvas).mockResolvedValue(
      document.createElement("canvas"),
    );
    vi.mocked(fetchSampleLabelCanvas).mockReset();
    vi.mocked(fetchSampleLabelCanvas).mockResolvedValue(
      document.createElement("canvas"),
    );
    vi.mocked(reportPrintResult).mockReset();
    vi.mocked(reportPrintResult).mockResolvedValue({ success: true });
    vi.mocked(logBridgeEvent).mockReset();
    vi.mocked(logBridgeEvent).mockResolvedValue({ success: true });
    vi.mocked(claimBridgeJob).mockReset();
    vi.mocked(claimBridgeJob).mockResolvedValue({
      ok: false,
      reason: "empty",
    });
    vi.mocked(bridgeHeartbeat).mockReset().mockResolvedValue("ok");
    vi.mocked(ensureBridgePrinter)
      .mockReset()
      .mockResolvedValue({ success: true });
    vi.mocked(useJobDelivery).mockReset();
  });

  it("does not claim or print jobs when the configured printer differs", async () => {
    vi.mocked(ensureBridgePrinter).mockResolvedValueOnce({
      success: false,
      error: "Another printer is configured.",
    });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /^connect printer$/i }));
    await waitFor(() => expect(disconnectPrinter).toHaveBeenCalled());
    expect(claimBridgeJob).not.toHaveBeenCalled();
    expect(printLabel).not.toHaveBeenCalled();
  });

  it("never delivers or claims jobs while the booth's printer is still being checked", async () => {
    let resolveRegistration!: (v: { success: true }) => void;
    vi.mocked(ensureBridgePrinter).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRegistration = resolve;
      }),
    );
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /^connect printer$/i }));
    await waitFor(() => expect(ensureBridgePrinter).toHaveBeenCalled());
    expect(vi.mocked(useJobDelivery).mock.calls.at(-1)?.[1]).toBeNull();
    expect(bridgeHeartbeat).not.toHaveBeenCalled();
    await act(async () => deliveredJob()());
    expect(claimBridgeJob).not.toHaveBeenCalled();
    await act(async () => resolveRegistration({ success: true }));
    await waitFor(() =>
      expect(screen.getByText("Connected")).toBeInTheDocument(),
    );
  });

  it("opens one chooser however fast Connect is clicked", async () => {
    renderPanel();
    const button = screen.getByRole("button", { name: /^connect printer$/i });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() =>
      expect(screen.getByText("Connected")).toBeInTheDocument(),
    );
    expect(connectPrinter).toHaveBeenCalledTimes(1);
  });

  it("forgets the remembered booth when it now uses another printer", async () => {
    window.localStorage.setItem(
      "printkit:bridge-last-booth",
      JSON.stringify({ locationId: "loc-1", label: "Booth One" }),
    );
    vi.mocked(ensureBridgePrinter).mockResolvedValueOnce({
      success: false,
      error:
        "That booth already has a different printer. Open Printers and press Change printer.",
    });
    renderPanel();
    fireEvent.click(
      within(await screen.findByRole("status")).getByRole("button", {
        name: "Reconnect printer",
      }),
    );
    await waitFor(() => expect(disconnectPrinter).toHaveBeenCalled());
    expect(
      window.localStorage.getItem("printkit:bridge-last-booth"),
    ).toBeNull();
  });

  it("offers the pair button again after a failed pairing", async () => {
    vi.mocked(connectPrinter).mockRejectedValueOnce(new Error("cancelled"));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /^connect printer$/i }));
    expect(
      await screen.findByText(/could not pair with the printer/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => {
      expect(screen.getByText("Connected")).toBeInTheDocument();
    });
    expect(connectPrinter).toHaveBeenCalledTimes(2);
  });

  it("disconnects a pairing completed after unmount", async () => {
    let finish!: (client: Awaited<ReturnType<typeof connectPrinter>>) => void;
    vi.mocked(connectPrinter).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { unmount } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /^connect printer$/i }));
    unmount();
    const client = { deviceName: "late" } as unknown as Awaited<
      ReturnType<typeof connectPrinter>
    >;
    await act(async () => finish(client));
    expect(disconnectPrinter).toHaveBeenCalledWith(client);
    expect(ensureBridgePrinter).not.toHaveBeenCalled();
  });

  it("drains the backlog after pairing without another realtime event", async () => {
    vi.mocked(claimBridgeJob)
      .mockResolvedValueOnce({ ok: true, jobId: "first", sentAt: ATTEMPT })
      .mockResolvedValueOnce({ ok: true, jobId: "second", sentAt: ATTEMPT });
    await connectPrinterUi();
    await waitFor(() =>
      expect(reportPrintResult).toHaveBeenCalledWith(
        "second",
        "printed",
        ATTEMPT,
      ),
    );
    expect(printLabel).toHaveBeenCalledTimes(2);
  });

  it("serializes test labels with real jobs", async () => {
    await connectPrinterUi();
    let release!: () => void;
    vi.mocked(printLabel).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    await act(async () => queueJob());
    fireEvent.click(screen.getByRole("button", { name: /print test/i }));
    expect(fetchSampleLabelCanvas).not.toHaveBeenCalled();
    await act(async () => release());
    await waitFor(() => expect(printLabel).toHaveBeenCalledTimes(2));
  });

  it("retries saving a result without failing or pausing", async () => {
    await connectPrinterUi();
    vi.mocked(reportPrintResult).mockRejectedValueOnce(new Error("offline"));
    await act(async () => queueJob());
    await waitFor(() => expect(reportPrintResult).toHaveBeenCalledTimes(2));
    expect(vi.mocked(reportPrintResult).mock.calls).toEqual([
      ["job-1", "printed", ATTEMPT],
      ["job-1", "printed", ATTEMPT],
    ]);
    expect(screen.queryByText(/Printing paused/)).toBeNull();
  });

  it("does not pause when the result can never be saved", async () => {
    await connectPrinterUi();
    vi.mocked(reportPrintResult).mockRejectedValue(new Error("offline"));
    await act(async () => queueJob());
    await waitFor(() => expect(reportPrintResult).toHaveBeenCalledTimes(3), {
      timeout: 3000,
    });
    await act(async () => queueJob());
    await waitFor(() => expect(printLabel).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/Printing paused/)).toBeNull();
  });

  it("shows why a booth could not be registered", async () => {
    vi.mocked(ensureBridgePrinter).mockResolvedValueOnce({
      success: false,
      error: "Booth not found.",
    });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /^connect printer$/i }));
    expect(
      await screen.findByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Booth not found.")).not.toHaveLength(0);
    expect(screen.queryByText(/Could not pair/)).toBeNull();
  });

  it("does not print a downloaded label after disconnecting", async () => {
    await connectPrinterUi();
    let finish!: (canvas: HTMLCanvasElement) => void;
    vi.mocked(fetchLabelCanvas).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await act(async () => queueJob());
    fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
    await act(async () => finish(document.createElement("canvas")));
    expect(printLabel).not.toHaveBeenCalled();
    expect(disconnectPrinter).toHaveBeenCalledTimes(1);
    // Never printed, so it must not sit in `sent` until it times out.
    await waitFor(() =>
      expect(reportPrintResult).toHaveBeenCalledWith(
        "job-1",
        "failed",
        ATTEMPT,
      ),
    );
  });

  it("fails a job claimed just as the vendor disconnected", async () => {
    await connectPrinterUi();
    let claimed!: () => void;
    vi.mocked(claimBridgeJob).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          claimed = () =>
            resolve({ ok: true, jobId: "job-9", sentAt: ATTEMPT });
        }),
    );
    await act(async () => deliveredJob()());
    fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
    await act(async () => claimed());

    await waitFor(() =>
      expect(reportPrintResult).toHaveBeenCalledWith(
        "job-9",
        "failed",
        ATTEMPT,
      ),
    );
    expect(fetchLabelCanvas).not.toHaveBeenCalled();
    expect(printLabel).not.toHaveBeenCalled();
  });

  it("connects the printer and registers it when pairing", async () => {
    await connectPrinterUi();

    expect(connectPrinter).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(ensureBridgePrinter).toHaveBeenCalledWith("loc-1", {
        createIfMissing: true,
      });
    });
    await waitFor(() =>
      expect(logBridgeEvent).toHaveBeenCalledWith("printer_paired"),
    );
  });

  it("claims any job already waiting when pairing finishes", async () => {
    await connectPrinterUi();

    await waitFor(() => {
      expect(claimBridgeJob).toHaveBeenCalledWith("loc-1");
    });
  });

  it("reports the printer as reachable only while it is paired", async () => {
    await connectPrinterUi();
    await waitFor(() => {
      expect(bridgeHeartbeat).toHaveBeenLastCalledWith("loc-1", true);
    });
  });

  it("reports a paused booth as not paired until Resume", async () => {
    vi.mocked(claimBridgeJob).mockResolvedValueOnce({
      ok: true,
      jobId: "job-1",
      sentAt: "2026-10-08T00:00:00Z",
    });
    vi.mocked(fetchLabelCanvas).mockRejectedValueOnce(new Error("boom"));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<Tree />);
    fireEvent.click(screen.getByRole("button", { name: "Connect printer" }));
    await screen.findAllByRole("button", { name: "Resume" });
    await waitFor(() => expect(bridgeHeartbeat).toHaveBeenCalled());
    vi.mocked(bridgeHeartbeat).mockClear();

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(bridgeHeartbeat).toHaveBeenCalledTimes(1);
    expect(bridgeHeartbeat).toHaveBeenLastCalledWith("loc-1", false);
    expect(disconnectPrinter).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: "Resume" })[0]);
    await waitFor(() => expect(bridgeHeartbeat).toHaveBeenCalledTimes(2));
    expect(bridgeHeartbeat).toHaveBeenLastCalledWith("loc-1", true);
  });

  it.each([
    [401, /You are signed out, so nothing is printing/],
    [503, /Could not check this booth/],
  ])(
    "registers nothing and says why when the probe answers %i",
    async (status, message) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status }));
      renderPanel();
      fireEvent.click(screen.getByRole("button", { name: "Connect printer" }));
      // Asked for inside the click, before any await, to keep the gesture.
      expect(connectPrinter).toHaveBeenCalled();
      expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
      expect(ensureBridgePrinter).not.toHaveBeenCalled();
      expect(logBridgeEvent).not.toHaveBeenCalled();
      expect(disconnectPrinter).toHaveBeenCalled();
    },
  );

  it("disconnects without logging when the session is gone", async () => {
    await connectPrinterUi();
    vi.mocked(logBridgeEvent).mockClear();
    const probe = vi.fn().mockResolvedValue({ status: 401 });
    vi.stubGlobal("fetch", probe);
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(disconnectPrinter).toHaveBeenCalled();
    await waitFor(() => expect(probe).toHaveBeenCalled());
    await act(async () => {});
    expect(logBridgeEvent).not.toHaveBeenCalled();
  });

  it("beats every 60 seconds, inside the 150 second online window", async () => {
    const spy = vi.spyOn(globalThis, "setInterval");
    await connectPrinterUi();
    await waitFor(() => {
      expect(spy.mock.calls.some(([, ms]) => ms === 60_000)).toBe(true);
    });
    spy.mockRestore();
  });

  it("tells the vendor when the printer drops and offers to reconnect", async () => {
    let dropped!: () => void;
    vi.mocked(onPrinterDisconnect).mockImplementationOnce((_client, cb) => {
      dropped = cb;
      return () => {};
    });
    await connectPrinterUi();

    act(() => dropped());

    expect(screen.queryByText("Connected")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /printer disconnected/i,
    );
    vi.mocked(bridgeHeartbeat).mockClear();
    fireEvent.click(screen.getAllByRole("button", { name: "Reconnect" })[0]);
    await waitFor(() => {
      expect(screen.getByText("Connected")).toBeInTheDocument();
    });
    expect(connectPrinter).toHaveBeenCalledTimes(2);
  });

  it("puts the in-row error message on its own full-width line", async () => {
    vi.mocked(connectPrinter).mockRejectedValueOnce(new Error("cancelled"));
    render(
      <BridgeProvider vendorId="vendor-1">
        <div data-testid="row" className="flex flex-wrap">
          <BridgeConnect locationId="loc-1" size="sm" inRow />
        </div>
      </BridgeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /^connect printer$/i }));
    const alert = await screen.findByRole("alert");
    const lineBox = alert.parentElement;
    expect(lineBox).toHaveClass("basis-full");
    expect(lineBox?.parentElement).toHaveClass("contents");
    expect(
      screen.getByRole("button", { name: "Try again" }).parentElement,
    ).toBe(lineBox?.parentElement);
  });

  it("sends no heartbeat before a printer is connected", () => {
    renderPanel();
    expect(bridgeHeartbeat).not.toHaveBeenCalled();
  });

  it("logs a disconnect and drops the printer when Disconnect is pressed", async () => {
    await connectPrinterUi();
    fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));

    expect(disconnectPrinter).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: /^connect printer$/i }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(logBridgeEvent).toHaveBeenCalledWith("bridge_disconnected"),
    );
  });

  it("previews without printing and prints the selected calibration sample once", async () => {
    await connectPrinterUi();
    vi.mocked(printLabel).mockClear();
    expect(
      screen.getByRole("link", { name: /open sample preview/i }),
    ).toHaveAttribute(
      "href",
      "/api/bridge/sample-label?location=loc-1&sample=b1-40x60",
    );
    expect(printLabel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /print one 40/i }));
    await waitFor(() =>
      expect(fetchSampleLabelCanvas).toHaveBeenCalledWith("loc-1", "b1-40x60"),
    );
    await waitFor(() => expect(printLabel).toHaveBeenCalledTimes(1));
  });

  it("prints a test label at the booth's own size", async () => {
    await connectPrinterUi();
    fireEvent.click(screen.getByRole("button", { name: /print test/i }));

    await waitFor(() => {
      expect(fetchSampleLabelCanvas).toHaveBeenCalledWith("loc-1");
    });
    expect(printLabel).toHaveBeenCalled();
  });

  it("prints one test label however many times Print test is clicked", async () => {
    await connectPrinterUi();
    vi.mocked(printLabel).mockClear();
    let finish!: () => void;
    vi.mocked(printLabel).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const button = screen.getByRole("button", { name: /print test/i });

    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(printLabel).toHaveBeenCalledTimes(1));
    expect(
      screen.getByRole("button", { name: /printing test/i }),
    ).toBeDisabled();

    await act(async () => finish());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /print test/i })).toBeEnabled(),
    );
    expect(printLabel).toHaveBeenCalledTimes(1);
  });

  it("re-enables Print test after reconnecting when the printer dropped mid-print", async () => {
    let dropped!: () => void;
    vi.mocked(onPrinterDisconnect).mockImplementation((_client, cb) => {
      dropped = cb;
      return () => {};
    });
    await connectPrinterUi();
    vi.mocked(printLabel).mockImplementationOnce(
      () => new Promise<void>(() => {}),
    );
    fireEvent.click(screen.getByRole("button", { name: /print test/i }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /printing test/i }),
      ).toBeDisabled(),
    );

    act(() => dropped());
    fireEvent.click(screen.getAllByRole("button", { name: "Reconnect" })[0]);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /print test/i })).toBeEnabled(),
    );
  });

  describe("auto-print via job delivery", () => {
    it("claims the job, prints the server-rendered label and reports success", async () => {
      await connectPrinterUi();
      vi.mocked(claimBridgeJob).mockClear();

      await act(async () => {
        queueJob();
      });

      await waitFor(() => {
        expect(claimBridgeJob).toHaveBeenCalledWith("loc-1");
      });
      expect(fetchLabelCanvas).toHaveBeenCalledWith("job-1");
      expect(printLabel).toHaveBeenCalled();
      expect(reportPrintResult).toHaveBeenCalledWith(
        "job-1",
        "printed",
        ATTEMPT,
      );
    });

    it("prints nothing when the claim fails, so two bridges cannot double-print", async () => {
      await connectPrinterUi();
      vi.mocked(printLabel).mockClear();
      vi.mocked(reportPrintResult).mockClear();
      vi.mocked(claimBridgeJob).mockResolvedValue({
        ok: false,
        reason: "empty",
      });

      await act(async () => {
        deliveredJob()();
      });

      expect(printLabel).not.toHaveBeenCalled();
      expect(reportPrintResult).not.toHaveBeenCalled();
    });

    it("reports a failure when the label cannot be downloaded", async () => {
      await connectPrinterUi();
      vi.mocked(fetchLabelCanvas).mockRejectedValue(new Error("offline"));

      await act(async () => {
        queueJob();
      });

      await waitFor(() => {
        expect(reportPrintResult).toHaveBeenCalledWith(
          "job-1",
          "failed",
          ATTEMPT,
        );
      });
    });

    it("reports a failure when the printer rejects the print", async () => {
      await connectPrinterUi();
      vi.mocked(printLabel).mockRejectedValue(new Error("paper out"));

      await act(async () => {
        queueJob();
      });

      await waitFor(() => {
        expect(reportPrintResult).toHaveBeenCalledWith(
          "job-1",
          "failed",
          ATTEMPT,
        );
      });
    });

    it("serializes two jobs queued back to back", async () => {
      await connectPrinterUi();
      vi.mocked(printLabel).mockClear();

      let release = () => {};
      vi.mocked(printLabel).mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      );

      await act(async () => {
        queueJob("job-7");
        queueJob("job-8");
      });

      expect(printLabel).toHaveBeenCalledTimes(1);

      await act(async () => {
        release();
      });

      await waitFor(() => {
        expect(printLabel).toHaveBeenCalledTimes(2);
      });
    });

    it("claims nothing more after a failure until Resume is pressed", async () => {
      await connectPrinterUi();
      vi.mocked(claimBridgeJob).mockResolvedValue({
        ok: true,
        jobId: "job-1",
        sentAt: ATTEMPT,
      });
      vi.mocked(printLabel).mockRejectedValue(new Error("paper out"));
      vi.mocked(claimBridgeJob).mockClear();

      await act(async () => deliveredJob()());
      expect(claimBridgeJob).toHaveBeenCalledTimes(1);
      await act(async () => deliveredJob()());
      await act(async () => deliveredJob()());
      expect(claimBridgeJob).toHaveBeenCalledTimes(1);
      expect(screen.getAllByText(/Printing paused/)).not.toHaveLength(0);

      vi.mocked(printLabel).mockResolvedValue(undefined);
      vi.mocked(claimBridgeJob)
        .mockReset()
        .mockResolvedValueOnce({ ok: true, jobId: "job-2", sentAt: ATTEMPT })
        .mockResolvedValue({ ok: false, reason: "empty" });
      await act(async () => {
        fireEvent.click(screen.getAllByRole("button", { name: "Resume" })[0]);
      });
      await waitFor(() =>
        expect(reportPrintResult).toHaveBeenCalledWith(
          "job-2",
          "printed",
          ATTEMPT,
        ),
      );
      expect(screen.queryByText(/Printing paused/)).toBeNull();
    });

    it("forgets the pause on disconnect", async () => {
      await connectPrinterUi();
      vi.mocked(printLabel).mockRejectedValueOnce(new Error("paper out"));
      await act(async () => queueJob());
      expect(screen.getAllByText(/Printing paused/)).not.toHaveLength(0);

      fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
      vi.mocked(claimBridgeJob).mockClear();
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() => expect(claimBridgeJob).toHaveBeenCalled());
      expect(screen.queryByText(/Printing paused/)).toBeNull();
    });

    it("disconnects and says why when the printer was removed", async () => {
      await connectPrinterUi();
      vi.mocked(claimBridgeJob).mockResolvedValue({
        ok: false,
        reason: "refused",
      });
      await act(async () => deliveredJob()());

      expect(disconnectPrinter).toHaveBeenCalled();
      expect(screen.queryByText("Connected")).toBeNull();
      expect(screen.getAllByText(/removed or changed/)).not.toHaveLength(0);
      // Nothing left on screen can bring the printer back.
      expect(
        screen.queryByRole("button", { name: /connect|try again/i }),
      ).toBeNull();
      expect(
        screen.getAllByRole("link", { name: "Set up a printer" })[0],
      ).toHaveAttribute("href", "/dashboard/printers/new?location=loc-1");
      expect(ensureBridgePrinter).toHaveBeenCalledTimes(1);
      expect(
        window.localStorage.getItem("printkit:bridge-last-booth"),
      ).toBeNull();
    });

    it("refuses a reconnect to a printer removed while it was away", async () => {
      let drop!: () => void;
      vi.mocked(onPrinterDisconnect).mockImplementation((_client, onDrop) => {
        drop = onDrop;
        return () => {};
      });
      await connectPrinterUi();
      await act(async () => drop());
      vi.mocked(ensureBridgePrinter).mockResolvedValue({
        success: false,
        error: "This booth has no Bluetooth printer set up.",
      });

      await act(async () => {
        fireEvent.click(
          screen.getAllByRole("button", { name: "Reconnect" })[0],
        );
      });

      expect(ensureBridgePrinter).toHaveBeenLastCalledWith("loc-1", {
        createIfMissing: false,
      });
      expect(screen.getAllByText(/removed or changed/)).not.toHaveLength(0);
      expect(
        screen.queryByRole("button", { name: /connect|try again/i }),
      ).toBeNull();
    });

    it("says a booth of another account is not this one's", async () => {
      await connectPrinterUi();
      vi.mocked(claimBridgeJob).mockResolvedValue({
        ok: false,
        reason: "not-yours",
      });
      await act(async () => deliveredJob()());

      expect(screen.getAllByText(/different account/)).not.toHaveLength(0);
      expect(screen.queryByText(/removed or changed/)).toBeNull();
      expect(
        screen.queryByRole("link", { name: "Set up a printer" }),
      ).toBeNull();
    });

    it("announces the pause once and keeps focus after Resume", async () => {
      await connectPrinterUi();
      vi.mocked(printLabel).mockRejectedValueOnce(new Error("paper out"));
      await act(async () => queueJob());

      const alert = screen.getByRole("alert");
      expect(screen.getByRole("status")).not.toContainElement(alert);
      const resume = within(alert).getByRole("button", { name: "Resume" });
      resume.focus();
      await act(async () => {
        fireEvent.click(resume);
      });
      expect(document.activeElement).not.toBe(document.body);
    });

    it("stays connected when the printer lookup fails", async () => {
      await connectPrinterUi();
      vi.mocked(claimBridgeJob).mockResolvedValue({
        ok: false,
        reason: "unavailable",
      });
      await act(async () => deliveredJob()());

      expect(screen.getByText("Connected")).toBeInTheDocument();
      expect(disconnectPrinter).not.toHaveBeenCalled();
    });
  });

  describe("draining the queue", () => {
    const EMPTY = { ok: false, reason: "empty" } as const;
    const claimOf = (jobId: string) =>
      ({ ok: true, jobId, sentAt: ATTEMPT }) as const;

    // A server queue: each claim takes the oldest job still in it.
    function serverQueue(count: number) {
      const jobs = Array.from({ length: count }, (_, i) => `job-${i + 1}`);
      vi.mocked(claimBridgeJob).mockImplementation(async () => {
        const next = jobs.shift();
        return next ? claimOf(next) : EMPTY;
      });
    }

    const printedIds = () =>
      vi.mocked(fetchLabelCanvas).mock.calls.map(([jobId]) => jobId);

    it("leaves the order to the claim, whatever order events arrive in", async () => {
      await connectPrinterUi();
      serverQueue(2);
      vi.mocked(claimBridgeJob).mockClear();
      const hook = vi.mocked(useJobDelivery).mock.calls.at(-1)?.[2];

      // The newer job's event first.
      await act(async () => {
        hook?.();
        hook?.();
      });

      await waitFor(() => expect(printedIds()).toEqual(["job-1", "job-2"]));
      for (const call of vi.mocked(claimBridgeJob).mock.calls)
        expect(call).toEqual(["loc-1"]);
    });

    it("prints a backlog of 25 labels from one trigger", async () => {
      await connectPrinterUi();
      serverQueue(25);
      await act(async () => deliveredJob()());
      await waitFor(() => expect(printLabel).toHaveBeenCalledTimes(25), {
        timeout: 4000,
      });
    });

    it("looks again once for a job queued during the last empty claim", async () => {
      await connectPrinterUi();
      let answer!: () => void;
      vi.mocked(claimBridgeJob)
        .mockClear()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              answer = () => resolve(EMPTY);
            }),
        )
        .mockResolvedValueOnce(claimOf("late"));

      await act(async () => deliveredJob()());
      await act(async () => {
        deliveredJob()();
        deliveredJob()();
      });
      expect(claimBridgeJob).toHaveBeenCalledTimes(1);
      await act(async () => answer());

      await waitFor(() => expect(claimBridgeJob).toHaveBeenCalledTimes(3));
      await act(async () => {});
      expect(claimBridgeJob).toHaveBeenCalledTimes(3);
      expect(printedIds()).toEqual(["late"]);
    });

    it("ends the drain on a claim that fails, even with a trigger waiting", async () => {
      await connectPrinterUi();
      let fail!: () => void;
      vi.mocked(claimBridgeJob)
        .mockClear()
        .mockImplementationOnce(
          () =>
            new Promise((_resolve, reject) => {
              fail = () => reject(new Error("offline"));
            }),
        );

      await act(async () => deliveredJob()());
      await act(async () => deliveredJob()());
      await act(async () => fail());

      expect(claimBridgeJob).toHaveBeenCalledTimes(1);
      await act(async () => deliveredJob()());
      expect(claimBridgeJob).toHaveBeenCalledTimes(2);
    });

    it("stops at a failed label and drains the rest after Resume", async () => {
      await connectPrinterUi();
      serverQueue(15);
      vi.mocked(printLabel).mockRejectedValueOnce(new Error("paper out"));
      await act(async () => deliveredJob()());
      expect(printLabel).toHaveBeenCalledTimes(1);

      await act(async () => {
        fireEvent.click(screen.getAllByRole("button", { name: "Resume" })[0]);
      });
      await waitFor(() => expect(printLabel).toHaveBeenCalledTimes(15), {
        timeout: 4000,
      });
    });

    it("stops claiming when disconnected mid-drain", async () => {
      await connectPrinterUi();
      serverQueue(5);
      vi.mocked(claimBridgeJob).mockClear();
      let release!: () => void;
      vi.mocked(printLabel).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      );
      await act(async () => deliveredJob()());
      fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
      await act(async () => release());

      expect(claimBridgeJob).toHaveBeenCalledTimes(1);
      expect(printLabel).toHaveBeenCalledTimes(1);
    });

    async function reconnect() {
      fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() =>
        expect(screen.getByText("Connected")).toBeInTheDocument(),
      );
      await act(async () => {});
    }

    it.each(["claim", "print"])(
      "does not make a new connection wait behind an unfinished %s",
      async (step) => {
        await connectPrinterUi();
        let finishOld!: () => void;
        const hang = <T,>(value: T) =>
          new Promise<T>((resolve) => {
            finishOld = () => resolve(value);
          });
        if (step === "claim")
          vi.mocked(claimBridgeJob).mockImplementationOnce(() => hang(EMPTY));
        else
          vi.mocked(printLabel).mockImplementationOnce(() => hang(undefined));
        await act(async () =>
          step === "claim" ? deliveredJob()() : queueJob("old"),
        );

        await reconnect();
        await act(async () => queueJob("new"));

        await waitFor(() => expect(printedIds()).toContain("new"));
        await waitFor(() =>
          expect(reportPrintResult).toHaveBeenCalledWith(
            "new",
            "printed",
            ATTEMPT,
          ),
        );
        vi.mocked(claimBridgeJob).mockClear();
        await act(async () => finishOld());
        expect(claimBridgeJob).not.toHaveBeenCalled();
        expect(screen.queryByText(/Printing paused/)).toBeNull();
        expect(screen.getByText("Connected")).toBeInTheDocument();
      },
    );

    it("keeps the new drain's extra pass when an old claim answers late", async () => {
      await connectPrinterUi();
      const answers: (() => void)[] = [];
      const held = () =>
        new Promise<typeof EMPTY>((resolve) => {
          answers.push(() => resolve(EMPTY));
        });
      vi.mocked(claimBridgeJob).mockImplementationOnce(held);
      await act(async () => deliveredJob()());
      vi.mocked(claimBridgeJob).mockImplementationOnce(held);
      fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() => expect(answers).toHaveLength(2));
      vi.mocked(claimBridgeJob).mockResolvedValueOnce(claimOf("late"));

      await act(async () => deliveredJob()());
      await act(async () => answers[0]());
      await act(async () => answers[1]());

      await waitFor(() => expect(printedIds()).toEqual(["late"]));
    });

    it("leaves a new test print running when an old one finishes late", async () => {
      await connectPrinterUi();
      const releases: (() => void)[] = [];
      vi.mocked(printLabel).mockImplementation(
        () =>
          new Promise((resolve) => {
            releases.push(resolve);
          }),
      );
      const testButton = () =>
        screen.getByRole("button", { name: /print test/i });
      await act(async () => {
        fireEvent.click(testButton());
      });
      await reconnect();
      // Held on to, because its name changes while a test print runs.
      const button = testButton();
      await act(async () => {
        fireEvent.click(button);
      });
      await act(async () => releases[0]());

      expect(button).toBeDisabled();
      await act(async () => releases[1]());
      expect(button).toBeEnabled();
    });

    it("claims nothing more after the provider unmounts mid-drain", async () => {
      const { unmount } = renderPanel();
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() => expect(claimBridgeJob).toHaveBeenCalled());
      await act(async () => {});
      serverQueue(5);
      vi.mocked(claimBridgeJob).mockClear();
      let release!: () => void;
      vi.mocked(printLabel).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      );
      await act(async () => deliveredJob()());
      unmount();
      await act(async () => release());

      expect(claimBridgeJob).toHaveBeenCalledTimes(1);
    });

    it("prints a test label between two labels of a backlog", async () => {
      await connectPrinterUi();
      serverQueue(3);
      let release!: () => void;
      vi.mocked(printLabel).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      );
      const order: string[] = [];
      vi.mocked(fetchLabelCanvas).mockImplementation(async (jobId) => {
        order.push(jobId);
        return document.createElement("canvas");
      });
      vi.mocked(fetchSampleLabelCanvas).mockImplementation(async () => {
        order.push("test");
        return document.createElement("canvas");
      });

      await act(async () => deliveredJob()());
      fireEvent.click(screen.getByRole("button", { name: /print test/i }));
      await act(async () => release());

      await waitFor(() =>
        expect(order).toEqual(["job-1", "test", "job-2", "job-3"]),
      );
    });

    describe("with the real label download", () => {
      const png = {
        ok: true,
        status: 200,
        blob: async () => new Blob(),
      };
      let labelFetch: ReturnType<
        typeof vi.fn<(url: string) => Promise<unknown>>
      >;

      beforeEach(async () => {
        const actual =
          await vi.importActual<typeof import("@/lib/label-image")>(
            "@/lib/label-image",
          );
        vi.mocked(fetchLabelCanvas).mockImplementation(actual.fetchLabelCanvas);
        labelFetch = vi.fn<(url: string) => Promise<unknown>>();
        vi.stubGlobal(
          "fetch",
          vi.fn((url: string) =>
            url === "/api/bridge/session"
              ? Promise.resolve({ status: 204 })
              : labelFetch(url),
          ),
        );
        vi.stubGlobal(
          "createImageBitmap",
          vi.fn().mockResolvedValue({ width: 1, height: 1, close: vi.fn() }),
        );
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
          drawImage: vi.fn(),
        } as unknown as CanvasRenderingContext2D);
      });
      afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
      });

      const saved = (result: string) =>
        waitFor(
          () =>
            expect(reportPrintResult).toHaveBeenCalledWith(
              "job-1",
              result,
              ATTEMPT,
            ),
          { timeout: 4000 },
        );

      it("prints once when the second attempt gets the label", async () => {
        await connectPrinterUi();
        labelFetch
          .mockRejectedValueOnce(new TypeError("offline"))
          .mockResolvedValue(png);
        await act(async () => queueJob());

        await saved("printed");
        expect(printLabel).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(/Printing paused/)).toBeNull();
      });

      it.each([
        [
          500,
          3,
          "Could not download the label. Check the internet connection.",
          /could not be downloaded/,
        ],
        [422, 1, "Could not draw the label.", /could not be drawn/],
      ])(
        "fails a %i label without blaming the printer",
        async (status, attempts, message, banner) => {
          const toastError = vi.spyOn(toast, "error");
          await connectPrinterUi();
          labelFetch.mockResolvedValue({ ok: false, status });
          await act(async () => queueJob());

          await saved("failed");
          expect(labelFetch).toHaveBeenCalledTimes(attempts);
          expect(toastError).toHaveBeenCalledWith(message);
          expect(screen.getAllByText(banner)).not.toHaveLength(0);
          expect(screen.queryByText(/Check the printer/)).toBeNull();
          expect(printLabel).not.toHaveBeenCalled();
        },
      );
    });
  });

  describe("after a booth was refused", () => {
    const NONE = {
      success: false,
      error: "This booth has no Bluetooth printer set up.",
    } as const;

    // Stands for in-app navigation: the provider stays, the page is swapped.
    function Page({ show, forget }: { show: boolean; forget?: boolean }) {
      return (
        <BridgeProvider vendorId="vendor-1">
          {forget && <ForgetButton />}
          {show && <BridgePanel locationId="loc-1" label="Booth One" />}
        </BridgeProvider>
      );
    }

    function ForgetButton() {
      const { forget } = useBridge();
      return <button onClick={() => forget("loc-1")}>forget booth</button>;
    }

    async function refused(reason: "refused" | "not-yours" = "refused") {
      const view = render(<Page show />);
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() => expect(claimBridgeJob).toHaveBeenCalled());
      vi.mocked(claimBridgeJob).mockResolvedValue({ ok: false, reason });
      await act(async () => deliveredJob()());
      expect(screen.getByRole("button", { name: "Dismiss" })).toBeVisible();
      return view;
    }

    async function reopen(view: ReturnType<typeof render>) {
      view.rerender(<Page show={false} />);
      await act(async () => view.rerender(<Page show />));
    }

    const connectButton = () =>
      screen.queryByRole("button", { name: /^connect printer$/i });

    it("offers Connect again once the printer has been set up again", async () => {
      const view = await refused();
      vi.mocked(ensureBridgePrinter).mockClear();
      await reopen(view);

      expect(ensureBridgePrinter).toHaveBeenCalledWith("loc-1", {
        createIfMissing: false,
      });
      expect(connectButton()).toBeInTheDocument();
      expect(screen.queryByText(/removed or changed/)).toBeNull();
    });

    it("stays refused while the printer is still missing", async () => {
      const view = await refused();
      vi.mocked(ensureBridgePrinter).mockResolvedValue(NONE);
      await reopen(view);

      expect(screen.getByText(/removed or changed/)).toBeInTheDocument();
      expect(connectButton()).toBeNull();
    });

    it("does not let an earlier check lift a newer refusal", async () => {
      const view = await refused();
      let answer!: (result: { success: true }) => void;
      vi.mocked(ensureBridgePrinter).mockReturnValueOnce(
        new Promise((done) => {
          answer = done;
        }),
      );
      await reopen(view);
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      await act(async () => {
        fireEvent.click(connectButton()!);
      });
      expect(screen.getByText(/removed or changed/)).toBeInTheDocument();

      await act(async () => answer({ success: true }));
      expect(screen.getByText(/removed or changed/)).toBeInTheDocument();
    });

    it("can be dismissed", async () => {
      await refused();
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByText(/removed or changed/)).toBeNull();
      expect(connectButton()).toBeInTheDocument();
    });

    it("lets another account's refusal be dismissed, or lifted after signing back in", async () => {
      const view = await refused("not-yours");
      vi.mocked(ensureBridgePrinter).mockResolvedValue({
        success: false,
        error: "Booth not found.",
      });
      await reopen(view);
      expect(screen.getByText(/different account/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Dismiss" })).toBeVisible();

      vi.mocked(ensureBridgePrinter).mockResolvedValue({ success: true });
      await reopen(view);
      expect(screen.queryByText(/different account/)).toBeNull();
      expect(connectButton()).toBeInTheDocument();
    });

    it("asks nothing of a signed-out session", async () => {
      const view = await refused("not-yours");
      vi.mocked(ensureBridgePrinter).mockClear();
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 401 }));
      await reopen(view);

      expect(ensureBridgePrinter).not.toHaveBeenCalled();
      expect(screen.getByText(/different account/)).toBeInTheDocument();
    });

    it("is cleared when this tab removes the booth's printer", async () => {
      const view = await refused();
      view.rerender(<Page show forget />);
      fireEvent.click(screen.getByRole("button", { name: "forget booth" }));
      expect(screen.queryByText(/removed or changed/)).toBeNull();
      expect(connectButton()).toBeInTheDocument();
    });
  });

  describe("when this tab removes the booth's printer", () => {
    function Forget({ id }: { id: string }) {
      const { forget } = useBridge();
      return <button onClick={() => forget(id)}>forget {id}</button>;
    }

    it("disconnects that booth at once, and no other", async () => {
      render(
        <BridgeProvider vendorId="vendor-1">
          <BridgePanel locationId="loc-1" label="Booth One" />
          <Forget id="loc-1" />
          <Forget id="loc-2" />
        </BridgeProvider>,
      );
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() =>
        expect(screen.getByText("Connected")).toBeInTheDocument(),
      );
      fireEvent.click(screen.getByRole("button", { name: "forget loc-2" }));
      expect(screen.getByText("Connected")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "forget loc-1" }));
      expect(screen.queryByText("Connected")).toBeNull();
      expect(disconnectPrinter).toHaveBeenCalled();
    });
  });

  describe("when PrintKit stops answering", () => {
    async function beats(count: number) {
      for (let i = 0; i < count; i += 1) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });
      }
    }

    async function connectWithFakeTimers() {
      vi.useFakeTimers();
      renderPanel();
      await act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: /^connect printer$/i }),
        );
        await vi.advanceTimersByTimeAsync(0);
      });
    }

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    const signedOut = () =>
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ status: 401 } as Response),
      );
    const signedIn = () =>
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ status: 204 } as Response),
      );

    it("asks the vendor to sign in again, then recovers", async () => {
      signedIn();
      await connectWithFakeTimers();
      signedOut();
      vi.mocked(bridgeHeartbeat).mockClear();
      vi.mocked(claimBridgeJob).mockClear();
      await beats(1);
      await act(async () => deliveredJob()());

      // A signed-out action could navigate away and drop Bluetooth.
      expect(bridgeHeartbeat).not.toHaveBeenCalled();
      expect(claimBridgeJob).not.toHaveBeenCalled();
      expect(
        screen.getAllByRole("link", { name: "Sign in again" }),
      ).not.toHaveLength(0);
      expect(screen.queryByText("Connected")).toBeNull();

      signedIn();
      await beats(1);
      expect(screen.queryAllByText(/signed out/)).toHaveLength(0);
      expect(screen.getByText("Connected")).toBeInTheDocument();
    });

    it.each([
      ["signed out", 401],
      ["unconfirmed", 503],
    ])(
      "saves no print result while the session is %s",
      async (_name, status) => {
        const toastError = vi.spyOn(toast, "error");
        signedIn();
        await connectWithFakeTimers();
        // The session lapses between the claim and the save.
        vi.mocked(printLabel).mockImplementationOnce(async () => {
          vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status }));
        });
        await act(async () => {
          queueJob();
          await vi.advanceTimersByTimeAsync(2000);
        });

        expect(printLabel).toHaveBeenCalled();
        expect(reportPrintResult).not.toHaveBeenCalled();
        expect(toastError).toHaveBeenCalledWith(
          "Print status could not be saved. Check the label before reprinting.",
        );
        expect(disconnectPrinter).not.toHaveBeenCalled();
        expect(
          screen.getByRole("button", { name: "Disconnect" }),
        ).toBeVisible();
        toastError.mockRestore();
      },
    );

    it("notices a removed printer while paused", async () => {
      signedIn();
      await connectWithFakeTimers();
      vi.mocked(printLabel).mockRejectedValueOnce(new Error("paper out"));
      await act(async () => queueJob());
      expect(screen.getAllByText(/Printing paused/)).not.toHaveLength(0);

      vi.mocked(bridgeHeartbeat).mockResolvedValue("refused");
      await beats(1);

      expect(disconnectPrinter).toHaveBeenCalled();
      expect(screen.getAllByText(/removed or changed/)).not.toHaveLength(0);
    });

    it("counts a beat the server could not check as missed", async () => {
      signedIn();
      await connectWithFakeTimers();
      vi.mocked(bridgeHeartbeat).mockResolvedValue("unavailable");
      await beats(3);
      expect(screen.getAllByText(/Cannot reach PrintKit/)).not.toHaveLength(0);
      expect(screen.queryByText("Connected")).toBeNull();
    });

    it("says it cannot be reached only after several missed beats", async () => {
      signedIn();
      await connectWithFakeTimers();
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
      vi.mocked(bridgeHeartbeat).mockRejectedValue(new Error("offline"));
      await beats(2);
      expect(screen.queryAllByText(/Cannot reach PrintKit/)).toHaveLength(0);
      await beats(1);
      expect(screen.getAllByText(/Cannot reach PrintKit/)).not.toHaveLength(0);

      signedIn();
      vi.mocked(bridgeHeartbeat).mockResolvedValue("ok");
      await beats(1);
      expect(screen.queryAllByText(/Cannot reach PrintKit/)).toHaveLength(0);
    });
  });

  describe("across dashboard navigation", () => {
    it("stays connected and keeps printing when the page content is swapped", async () => {
      const { rerender } = render(
        <BridgeProvider vendorId="vendor-1">
          <BridgePanel locationId="loc-1" label="Booth One" />
        </BridgeProvider>,
      );
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() =>
        expect(screen.getByText("Connected")).toBeInTheDocument(),
      );

      rerender(
        <BridgeProvider vendorId="vendor-1">
          <p>another dashboard page</p>
        </BridgeProvider>,
      );
      expect(disconnectPrinter).not.toHaveBeenCalled();

      vi.mocked(printLabel).mockClear();
      await act(async () => queueJob());
      await waitFor(() => expect(printLabel).toHaveBeenCalledTimes(1));

      rerender(
        <BridgeProvider vendorId="vendor-1">
          <BridgePanel locationId="loc-1" label="Booth One" />
        </BridgeProvider>,
      );
      expect(screen.getByText("Connected")).toBeInTheDocument();
    });

    it("disconnects when the provider itself unmounts", async () => {
      const { unmount } = renderPanel();
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() =>
        expect(screen.getAllByText("Connected").length).toBeGreaterThan(0),
      );
      unmount();
      expect(disconnectPrinter).toHaveBeenCalled();
    });
  });

  describe("leave guard", () => {
    function unload(): Event {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event;
    }

    it("asks before a reload only while a printer is connected", async () => {
      renderPanel();
      expect(unload().defaultPrevented).toBe(false);
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() =>
        expect(screen.getAllByText("Connected").length).toBeGreaterThan(0),
      );
      // The effect that adds the listener can run after the text shows.
      await waitFor(() => expect(unload().defaultPrevented).toBe(true));
      fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
      await waitFor(() => expect(unload().defaultPrevented).toBe(false));
    });

    it("does not intercept in-app link clicks", async () => {
      const ask = vi.spyOn(window, "confirm");
      await connectPrinterUi();
      const anchor = document.createElement("a");
      anchor.href = "/dashboard/history";
      document.body.append(anchor);
      const click = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      });
      anchor.dispatchEvent(click);
      anchor.remove();
      expect(ask).not.toHaveBeenCalled();
      expect(click.defaultPrevented).toBe(false);
      ask.mockRestore();
    });
  });

  describe("header status", () => {
    it("is hidden when a printer was never connected", () => {
      renderPanel();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("shows the connected booth and then a Reconnect after a drop", async () => {
      let dropped!: () => void;
      vi.mocked(onPrinterDisconnect).mockImplementationOnce((_client, cb) => {
        dropped = cb;
        return () => {};
      });
      await connectPrinterUi();
      expect(screen.getByRole("status")).toHaveTextContent(
        "Printer connected: Booth One",
      );

      act(() => dropped());
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("Printer disconnected");
      fireEvent.click(
        within(status).getByRole("button", { name: "Reconnect" }),
      );
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          "Printer connected",
        ),
      );
    });

    it("offers Reconnect printer after a reload for the remembered booth", async () => {
      window.localStorage.setItem(
        "printkit:bridge-last-booth",
        JSON.stringify({ locationId: "loc-1", label: "Booth One" }),
      );
      renderPanel();
      const status = await screen.findByRole("status");
      expect(status).toHaveTextContent("Printer not connected: Booth One");
      fireEvent.click(
        within(status).getByRole("button", { name: "Reconnect printer" }),
      );
      await waitFor(() =>
        expect(ensureBridgePrinter).toHaveBeenCalledWith("loc-1", {
          createIfMissing: false,
        }),
      );
    });

    it("ignores corrupt remembered-booth data and forgets it on disconnect", async () => {
      window.localStorage.setItem("printkit:bridge-last-booth", "{nope");
      renderPanel();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: /^connect printer$/i }),
      );
      await waitFor(() =>
        expect(screen.getByText("Connected")).toBeInTheDocument(),
      );
      fireEvent.click(screen.getByRole("button", { name: /^disconnect$/i }));
      expect(
        window.localStorage.getItem("printkit:bridge-last-booth"),
      ).toBeNull();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("shows a status but no booth name when the booth has no label", async () => {
      window.localStorage.setItem(
        "printkit:bridge-last-booth",
        JSON.stringify({ locationId: "loc-1" }),
      );
      renderPanel();
      expect(await screen.findByRole("status")).toHaveTextContent(
        /^Printer not connected\s*Reconnect printer$/,
      );
    });
  });

  describe("one booth per tab", () => {
    it("disables Connect for a second booth while the first is connected", async () => {
      render(
        <BridgeProvider vendorId="vendor-1">
          <BridgePanel locationId="loc-1" />
          <BridgePanel locationId="loc-2" />
        </BridgeProvider>,
      );
      fireEvent.click(
        screen.getAllByRole("button", { name: /^connect printer$/i })[0],
      );
      await waitFor(() =>
        expect(screen.getByText("Connected")).toBeInTheDocument(),
      );
      expect(
        screen.getByRole("button", { name: /^connect printer$/i }),
      ).toBeDisabled();
      expect(screen.getByText(/another booth is connected/i)).toBeVisible();
      expect(connectPrinter).toHaveBeenCalledTimes(1);
    });
  });

  describe("Bluetooth support", () => {
    it("tells an iPhone or iPad user Bluetooth will not work, with no pair button", () => {
      vi.mocked(getBluetoothSupport).mockReturnValue("ios");
      renderPanel();
      expect(
        screen.getByText("Bluetooth printing does not work on iPhone or iPad"),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          /Apple blocks Bluetooth for websites on iPhone and iPad/,
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(connectPrinter).not.toHaveBeenCalled();
    });

    it("shows only a one-line message in compact rows", () => {
      vi.mocked(getBluetoothSupport).mockReturnValue("ios");
      render(
        <BridgeProvider vendorId="vendor-1">
          <BridgeConnect locationId="loc-1" size="sm" />
        </BridgeProvider>,
      );
      expect(
        screen.getByText("Not available on iPhone or iPad."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("asks an unsupported desktop browser to switch to Chrome or Edge", () => {
      vi.mocked(getBluetoothSupport).mockReturnValue("unsupported-browser");
      renderPanel();
      expect(screen.getByText(/in Chrome or Edge/)).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("asks for https when the page is not a secure context", () => {
      vi.mocked(getBluetoothSupport).mockReturnValue("insecure-context");
      renderPanel();
      expect(
        screen.getByText("Bluetooth needs a secure connection"),
      ).toBeInTheDocument();
    });
  });
});
