import { describe, it, expect, vi, beforeEach } from "vitest";
import { JOB_EXPIRY_MS } from "./job-expiry";

const limitMock = vi.fn();
const fromMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => Promise.resolve({ from: fromMock }),
}));

const updatePrintJobStatusMock = vi.fn().mockResolvedValue({ ok: true });
vi.mock("@/lib/print-jobs", () => ({
  updatePrintJobStatus: (...args: unknown[]) =>
    updatePrintJobStatusMock(...args),
}));

vi.mock("@/lib/printers", () => ({ getPrinterByLocation: vi.fn() }));
vi.mock("@/lib/connectors/vendor-cloud/service", () => ({
  sendVendorCloudJob: vi.fn(),
  reconcileVendorCloudJob: vi.fn(),
}));

const listActiveLocationsMock = vi.fn();
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: (...args: unknown[]) => listActiveLocationsMock(...args),
}));

import { sweepUnroutedJobs, sweepVendorJobs } from "./job-dispatch";

function unroutedRows(rows: unknown[], error: unknown = null) {
  limitMock.mockResolvedValue({ data: rows, error });
  const chain = {
    eq: vi.fn(),
    is: vi.fn(),
    in: vi.fn(),
    order: vi.fn(),
    limit: limitMock,
  };
  chain.in.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.is.mockReturnValue(chain);
  chain.order.mockReturnValue(chain);
  fromMock.mockReturnValue({ select: () => chain });
  return chain;
}

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

describe("sweepUnroutedJobs", () => {
  beforeEach(() => {
    limitMock.mockReset();
    fromMock.mockReset();
    updatePrintJobStatusMock.mockClear();
    listActiveLocationsMock.mockReset().mockResolvedValue([]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("fails an unrouted job older than the expiry window as unrouted", async () => {
    unroutedRows([
      { id: "old", created_at: ago(JOB_EXPIRY_MS + 60_000), requeued_at: null },
    ]);
    await sweepUnroutedJobs("vendor-1");
    expect(updatePrintJobStatusMock).toHaveBeenCalledWith(
      "old",
      "failed",
      "unrouted",
      { locationId: null, expectedStatus: "queued", requeuedAt: null },
    );
  });

  it("leaves a fresh unrouted job alone", async () => {
    unroutedRows([{ id: "new", created_at: ago(60_000), requeued_at: null }]);
    await sweepUnroutedJobs("vendor-1");
    expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
  });

  it("measures age from the last requeue when there is one", async () => {
    unroutedRows([
      {
        id: "requeued",
        created_at: ago(JOB_EXPIRY_MS * 3),
        requeued_at: ago(60_000),
      },
    ]);
    await sweepUnroutedJobs("vendor-1");
    expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
  });

  it("does not throw when the read fails", async () => {
    unroutedRows([], { message: "boom" });
    await expect(sweepUnroutedJobs("vendor-1")).resolves.toBeUndefined();
    expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
  });

  it("does not throw when the client itself throws", async () => {
    fromMock.mockImplementation(() => {
      throw new Error("down");
    });
    await expect(sweepUnroutedJobs("vendor-1")).resolves.toBeUndefined();
  });
});

describe("sweepVendorJobs", () => {
  it("does not throw when listing locations fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    listActiveLocationsMock.mockRejectedValue(new Error("down"));
    await expect(sweepVendorJobs("vendor-1")).resolves.toBeUndefined();
  });

  it("does not throw when the client throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    listActiveLocationsMock.mockResolvedValue([{ id: "loc-1" }]);
    fromMock.mockImplementation(() => {
      throw new Error("down");
    });
    await expect(sweepVendorJobs("vendor-1")).resolves.toBeUndefined();
  });

  it("sweeps unrouted jobs and each active location", async () => {
    listActiveLocationsMock.mockResolvedValue([{ id: "loc-1" }]);
    unroutedRows([]);
    await sweepVendorJobs("vendor-1");
    expect(listActiveLocationsMock).toHaveBeenCalledWith("vendor-1");
    expect(fromMock).toHaveBeenCalledWith("print_jobs");
  });
});
