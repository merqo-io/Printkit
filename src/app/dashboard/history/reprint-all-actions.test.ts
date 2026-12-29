import { describe, it, expect, vi, beforeEach } from "vitest";

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

const sessionClient = {};
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => ({
    supabase: sessionClient,
    user: { id: "vendor-1" },
  }),
}));

const selectMock = vi.fn();
vi.mock("@/lib/reprint-all", () => ({
  selectReprintable: (...args: unknown[]) => selectMock(...args),
}));

const requeueMock = vi.fn();
vi.mock("@/lib/requeue", () => ({
  requeueFailedJobs: (...args: unknown[]) => requeueMock(...args),
}));

const hasAccessMock = vi.fn();
vi.mock("@/lib/vendor-entitlement", () => ({
  LABELS_UPGRADE_MESSAGE: "upgrade message",
  vendorHasLabelAccess: (...args: unknown[]) => hasAccessMock(...args),
}));
vi.mock("@/lib/upgrade-url", () => ({
  merqoUpgradeUrl: () => "https://merqo.io/upgrade",
}));

const dispatchJobsMock = vi.fn(async (_ids: string[]) => {});
vi.mock("@/lib/job-dispatch", () => ({
  dispatchJob: vi.fn(),
  dispatchJobs: (ids: string[]) => dispatchJobsMock(ids),
}));
vi.mock("@/lib/after-response", () => ({
  runAfterResponse: (_label: string, fn: () => Promise<void>) => void fn(),
}));
vi.mock("@/lib/print-jobs", () => ({ updatePrintJobStatus: vi.fn() }));
vi.mock("@/lib/print-locations", () => ({ saveLocationAlias: vi.fn() }));

const insertMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({
    from: () => ({ insert: insertMock }),
  }),
}));

import { reprintAllFailed } from "./actions";

const FAILED = { success: false, error: "Could not reprint the labels" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  selectMock.mockResolvedValue({
    ids: ["a", "b", "c"],
    needBooth: 1,
    remaining: 2,
  });
  hasAccessMock.mockResolvedValue(true);
  requeueMock.mockResolvedValue({ jobIds: ["c", "a"] });
  insertMock.mockResolvedValue({ error: null });
});

describe("reprintAllFailed", () => {
  it("requeues the server's selection and dispatches only what was written", async () => {
    expect(await reprintAllFailed()).toEqual({
      success: true,
      requeued: 2,
      needBooth: 1,
      remaining: 2,
    });
    expect(selectMock).toHaveBeenCalledWith(sessionClient, "vendor-1");
    expect(hasAccessMock).toHaveBeenCalledExactlyOnceWith("vendor-1");
    expect(requeueMock).toHaveBeenCalledExactlyOnceWith("vendor-1", [
      "a",
      "b",
      "c",
    ]);
    expect(dispatchJobsMock).toHaveBeenCalledExactlyOnceWith(["a", "c"]);
    expect(insertMock).toHaveBeenCalledExactlyOnceWith({
      admin_id: "vendor-1",
      action: "manual_reprint_all",
      target_id: null,
      detail: { count: 2, ids: ["a", "c"] },
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/dashboard/history");
    expect(revalidatePathMock).toHaveBeenCalledWith("/dashboard");
  });

  it("refuses a vendor without labels", async () => {
    hasAccessMock.mockResolvedValue(false);
    expect(await reprintAllFailed()).toEqual({
      success: false,
      error: "upgrade message",
      upgradeUrl: "https://merqo.io/upgrade",
    });
    expect(requeueMock).not.toHaveBeenCalled();
  });

  it("changes nothing when access is unknown", async () => {
    hasAccessMock.mockResolvedValue(null);
    expect(await reprintAllFailed()).toEqual(FAILED);
    expect(requeueMock).not.toHaveBeenCalled();
  });

  it("reports a failed selection read", async () => {
    selectMock.mockResolvedValue(null);
    expect(await reprintAllFailed()).toEqual(FAILED);
    expect(requeueMock).not.toHaveBeenCalled();
  });

  it("reports a failed requeue", async () => {
    requeueMock.mockResolvedValue(null);
    expect(await reprintAllFailed()).toEqual(FAILED);
    expect(dispatchJobsMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("does nothing with nothing eligible", async () => {
    selectMock.mockResolvedValue({ ids: [], needBooth: 4, remaining: 0 });
    expect(await reprintAllFailed()).toEqual({
      success: true,
      requeued: 0,
      needBooth: 4,
      remaining: 0,
    });
    expect(hasAccessMock).not.toHaveBeenCalled();
    expect(requeueMock).not.toHaveBeenCalled();
  });

  it("neither dispatches nor audits when another press got there first", async () => {
    requeueMock.mockResolvedValue({ jobIds: [] });
    expect(await reprintAllFailed()).toMatchObject({
      success: true,
      requeued: 0,
    });
    expect(dispatchJobsMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it.each([
    () => insertMock.mockResolvedValue({ error: { message: "no" } }),
    () => insertMock.mockRejectedValue(new Error("no")),
  ])("stays successful when the audit write fails", async (arrange) => {
    arrange();
    expect(await reprintAllFailed()).toMatchObject({
      success: true,
      requeued: 2,
    });
    expect(console.error).toHaveBeenCalled();
  });
});
