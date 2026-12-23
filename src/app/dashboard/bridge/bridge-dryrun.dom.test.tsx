// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";

vi.mock("@/lib/bluetooth-support", () => ({
  getBluetoothSupport: vi.fn().mockReturnValue("unsupported-browser"),
}));
vi.mock("./use-job-delivery", () => ({ useJobDelivery: vi.fn() }));
vi.mock("@/lib/niimbot-print", () => ({
  connectPrinter: vi.fn(),
  printLabel: vi.fn(),
  disconnectPrinter: vi.fn().mockResolvedValue(undefined),
  onPrinterDisconnect: vi.fn().mockReturnValue(() => {}),
}));
vi.mock("@/lib/label-image", () => ({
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

import { connectPrinter, printLabel } from "@/lib/niimbot-print";
import { fetchLabelCanvas } from "@/lib/label-image";
import { reportPrintResult, claimBridgeJob, bridgeHeartbeat } from "./actions";
import { BridgeProvider } from "./bridge-provider";
import { BridgePanel } from "./bridge-panel";

const ATTEMPT = "2026-12-10T09:00:00.123456+00:00";

describe("bridge dry run", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 204 }));
    vi.mocked(claimBridgeJob)
      .mockReset()
      .mockResolvedValueOnce({
        ok: true,
        jobId: "job-12345678",
        sentAt: ATTEMPT,
      })
      .mockResolvedValue({ ok: false, reason: "empty" });
    vi.mocked(fetchLabelCanvas)
      .mockReset()
      .mockResolvedValue({
        toDataURL: () => "data:image/png;base64,AAAA",
      } as unknown as HTMLCanvasElement);
    vi.mocked(reportPrintResult)
      .mockReset()
      .mockResolvedValue({ success: true });
    vi.mocked(bridgeHeartbeat).mockReset().mockResolvedValue("ok");
    vi.mocked(printLabel).mockReset();
    vi.mocked(connectPrinter).mockReset();
  });

  it("claims, shows the label and reports it printed without any Bluetooth", async () => {
    render(
      <BridgeProvider vendorId="vendor-1">
        <BridgePanel locationId="loc-1" label="Booth" dryRun />
      </BridgeProvider>,
    );
    expect(screen.getByText("Dry run is on")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Start dry run" }));
    expect(claimBridgeJob).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/marked printed/);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Start dry run" }),
    );

    const image = await screen.findByAltText("Rendered label");
    expect(image).toHaveAttribute("src", "data:image/png;base64,AAAA");
    await waitFor(() =>
      expect(reportPrintResult).toHaveBeenCalledWith(
        "job-12345678",
        "printed",
        ATTEMPT,
      ),
    );
    expect(connectPrinter).not.toHaveBeenCalled();
    expect(printLabel).not.toHaveBeenCalled();
    expect(bridgeHeartbeat).toHaveBeenCalledWith("loc-1", false);
  });
});
