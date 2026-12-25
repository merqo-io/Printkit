import { describe, it, expect, vi, beforeEach } from "vitest";

// The real session helper runs, so a redirect or a terms check would show.
const { getUserMock, redirectMock, legalMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  redirectMock: vi.fn(),
  legalMock: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/lib/legal-gate", () => ({
  checkLegalAcceptance: legalMock,
  requireCurrentLegalAcceptance: legalMock,
}));
const signedIn = { data: { user: { id: "vendor-1" } }, error: null };
const rpcMock = vi.fn().mockResolvedValue({ data: true, error: null });

const updatePrintJobStatusMock = vi.fn();
vi.mock("@/lib/print-jobs", () => ({
  updatePrintJobStatus: (...args: unknown[]) =>
    updatePrintJobStatusMock(...args),
}));

const ATTEMPT = "2026-10-08T00:00:00.123456+00:00";
const sessionFilters: Array<[string, unknown]> = [];
const maybeSingleMock = vi.fn();
const sessionQuery = {
  eq(column: string, value: unknown) {
    sessionFilters.push([column, value]);
    return sessionQuery;
  },
  maybeSingle: maybeSingleMock,
};
const sessionFromMock = vi.fn((table: string) => {
  if (table === "print_jobs") {
    return {
      select: () => sessionQuery,
    };
  }
  throw new Error(`unexpected table on session client: ${table}`);
});

const insertMock = vi.fn().mockResolvedValue({ error: null });
const locationMaybeSingleMock = vi.fn();
const printerRowMock = vi.fn();
const serviceFromMock = vi.fn((table: string) => {
  if (table === "printers") {
    return { select: () => ({ eq: () => ({ maybeSingle: printerRowMock }) }) };
  }
  if (table === "admin_audit") {
    return { insert: insertMock };
  }
  if (table === "print_locations") {
    return {
      select: () => ({
        eq: () => ({ eq: () => ({ maybeSingle: locationMaybeSingleMock }) }),
      }),
    };
  }
  throw new Error(`unexpected table on service client: ${table}`);
});
const service = { from: serviceFromMock, rpc: rpcMock };

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => Promise.resolve(service),
  createServerClient: () =>
    Promise.resolve({
      auth: { getUser: getUserMock },
      from: sessionFromMock,
    }),
}));

const claimJobMock = vi.fn();
const sweepLocationMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/job-dispatch", () => ({
  claimJob: (...args: unknown[]) => claimJobMock(...args),
  sweepLocation: (...args: unknown[]) => sweepLocationMock(...args),
}));

const createPrinterMock = vi.fn();
const getPrinterByLocationMock = vi.fn();
const touchPrinterSeenMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/printers", () => ({
  createPrinter: (...args: unknown[]) => createPrinterMock(...args),
  getPrinterByLocation: (...args: unknown[]) =>
    getPrinterByLocationMock(...args),
  touchPrinterSeen: (...args: unknown[]) => touchPrinterSeenMock(...args),
}));

import {
  reportPrintResult,
  logBridgeEvent,
  claimBridgeJob,
  bridgeHeartbeat,
  ensureBridgePrinter,
} from "./actions";
import { CHECK_FAILED_ERROR } from "./bridge-messages";

describe("reportPrintResult", () => {
  beforeEach(() => {
    updatePrintJobStatusMock.mockReset();
    maybeSingleMock.mockReset();
    sessionFilters.length = 0;
    sessionFromMock.mockClear();
    getUserMock.mockReset().mockResolvedValue(signedIn);
  });

  it("marks the job printed on success", async () => {
    maybeSingleMock.mockResolvedValue({
      data: { id: "job-1", status: "sent", sent_at: ATTEMPT },
      error: null,
    });
    updatePrintJobStatusMock.mockResolvedValue({ ok: true });

    const result = await reportPrintResult("job-1", "printed", ATTEMPT);

    expect(updatePrintJobStatusMock).toHaveBeenCalledWith(
      "job-1",
      "printed",
      undefined,
      { expectedStatus: "sent", sentAt: ATTEMPT },
    );
    expect(result).toEqual({ success: true });
  });

  it("marks the job failed and surfaces the error", async () => {
    maybeSingleMock.mockResolvedValue({
      data: { id: "job-1", status: "sent", sent_at: ATTEMPT },
      error: null,
    });
    updatePrintJobStatusMock.mockResolvedValue({
      ok: false,
      error: "Could not update print job status.",
    });

    const result = await reportPrintResult("job-1", "failed", ATTEMPT);

    expect(result).toEqual({
      success: false,
      error: "Could not update print job status.",
    });
    expect(updatePrintJobStatusMock).toHaveBeenCalledWith(
      "job-1",
      "failed",
      "driver_error",
      { expectedStatus: "sent", sentAt: ATTEMPT },
    );
  });

  it("refuses to update a job that doesn't belong to the calling vendor", async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null });

    const result = await reportPrintResult(
      "someone-elses-job",
      "printed",
      ATTEMPT,
    );

    expect(result).toEqual({ success: false, error: "Print job not found" });
    expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
  });

  it("scopes the ownership check to the calling vendor's id", async () => {
    maybeSingleMock.mockResolvedValue({ data: null, error: null });

    await reportPrintResult("job-1", "printed", ATTEMPT);

    expect(sessionFromMock).toHaveBeenCalledWith("print_jobs");
    expect(sessionFilters).toContainEqual(["vendor_id", "vendor-1"]);
    expect(sessionFilters).toContainEqual(["id", "job-1"]);
  });
});

describe("attempt identity", () => {
  beforeEach(() => {
    updatePrintJobStatusMock.mockReset().mockResolvedValue({ ok: true });
    maybeSingleMock.mockReset();
    sessionFilters.length = 0;
    getUserMock.mockReset().mockResolvedValue(signedIn);
  });
  it.each(["printed", "failed"] as const)(
    "acknowledges a duplicate %s result without another callback",
    async (status) => {
      maybeSingleMock.mockResolvedValue({
        data: { id: "job-1", status, sent_at: ATTEMPT },
        error: null,
      });
      expect(await reportPrintResult("job-1", status, ATTEMPT)).toEqual({
        success: true,
      });
      expect(sessionFilters).toContainEqual(["sent_at", ATTEMPT]);
      expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
    },
  );
  it("rejects an old result after the same job is reclaimed", async () => {
    const current = {
      id: "job-1",
      status: "sent",
      sent_at: "2026-10-08T00:00:01.123456+00:00",
    };
    maybeSingleMock.mockImplementation(async () => ({
      data:
        Object.fromEntries(sessionFilters).sent_at === current.sent_at
          ? current
          : null,
      error: null,
    }));
    expect((await reportPrintResult("job-1", "failed", ATTEMPT)).success).toBe(
      false,
    );
    expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
    sessionFilters.length = 0;
    expect(
      (await reportPrintResult("job-1", "printed", current.sent_at)).success,
    ).toBe(true);
    expect(updatePrintJobStatusMock).toHaveBeenCalledWith(
      "job-1",
      "printed",
      undefined,
      { expectedStatus: "sent", sentAt: current.sent_at },
    );
  });
  it("rejects an absent or invalid attempt before looking up a session", async () => {
    for (const timestamp of [
      undefined,
      "not-a-date",
      "2026-02-30T00:00:00Z",
      "2026-10-08T00:00:00.1234567Z",
    ]) {
      expect(
        (await reportPrintResult("job-1", "printed", timestamp as string))
          .success,
      ).toBe(false);
    }
    expect(getUserMock).not.toHaveBeenCalled();
  });
});

describe("logBridgeEvent", () => {
  beforeEach(() => {
    insertMock.mockClear();
    insertMock.mockResolvedValue({ error: null });
    serviceFromMock.mockClear();
    getUserMock.mockReset().mockResolvedValue(signedIn);
  });

  it("inserts an admin_audit row for the given action", async () => {
    const result = await logBridgeEvent("printer_paired");

    expect(insertMock).toHaveBeenCalledWith({
      admin_id: "vendor-1",
      action: "printer_paired",
      target_id: null,
      detail: null,
    });
    expect(result).toEqual({ success: true });
  });

  it("ignores any detail a caller sends", async () => {
    const call = logBridgeEvent as (...args: unknown[]) => Promise<unknown>;
    await call("bridge_disconnected", { reason: "x".repeat(10_000) });

    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "bridge_disconnected",
        detail: null,
      }),
    );
  });

  it("limits each user to 30 rows a minute under its own key", async () => {
    await logBridgeEvent("printer_paired");

    expect(rpcMock).toHaveBeenCalledWith("check_rate_limit", {
      p_key: "bridge-log:vendor-1",
      p_limit: 30,
      p_window_seconds: 60,
    });
  });

  it("inserts nothing over the limit", async () => {
    rpcMock.mockResolvedValueOnce({ data: false, error: null });

    expect((await logBridgeEvent("printer_paired")).success).toBe(false);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("surfaces an error when the insert fails", async () => {
    insertMock.mockResolvedValue({ error: { message: "boom" } });

    const result = await logBridgeEvent("printer_paired");

    expect(result).toEqual({ success: false, error: "Could not log event." });
  });
});

describe("bridge job claiming and health", () => {
  beforeEach(() => {
    getUserMock.mockReset().mockResolvedValue(signedIn);
    locationMaybeSingleMock.mockReset().mockResolvedValue({
      data: { id: "loc-1" },
      error: null,
    });
    printerRowMock.mockReset().mockResolvedValue({
      data: { connector: "bridge", catalog_id: "niimbot-b1" },
      error: null,
    });
    claimJobMock.mockReset();
    sweepLocationMock.mockClear();
    createPrinterMock.mockReset();
    getPrinterByLocationMock.mockReset().mockResolvedValue({
      id: "printer-1",
      catalog_id: "niimbot-b1",
      connector: "bridge",
    });
    touchPrinterSeenMock.mockClear();
  });

  it("claims a job before the bridge prints it", async () => {
    claimJobMock.mockResolvedValue({ id: "job-1", sent_at: ATTEMPT });

    expect(await claimBridgeJob("loc-1")).toEqual({
      ok: true,
      jobId: "job-1",
      sentAt: ATTEMPT,
    });
    expect(claimJobMock).toHaveBeenCalledWith("loc-1");
  });

  it("reports nothing to print when the job was already claimed", async () => {
    claimJobMock.mockResolvedValue(null);
    expect(await claimBridgeJob("loc-1")).toEqual({
      ok: false,
      reason: "empty",
    });
  });

  it("says a booth of another account is not the vendor's", async () => {
    locationMaybeSingleMock.mockResolvedValue({ data: null, error: null });

    expect(await claimBridgeJob("loc-9")).toEqual({
      ok: false,
      reason: "not-yours",
    });
    expect(claimJobMock).not.toHaveBeenCalled();
  });

  it.each([
    ["no printer", null],
    ["a cloud printer", { connector: "cloud_poll", catalog_id: "virtual" }],
    ["another bridge model", { connector: "bridge", catalog_id: "other" }],
  ])("refuses to claim at a booth with %s", async (_name, data) => {
    getPrinterByLocationMock.mockResolvedValue(data);
    printerRowMock.mockResolvedValue({ data, error: null });

    expect(await claimBridgeJob("loc-1")).toEqual({
      ok: false,
      reason: "refused",
    });
    expect(claimJobMock).not.toHaveBeenCalled();
  });

  it.each([
    ["booth", locationMaybeSingleMock],
    ["printer", printerRowMock],
  ])("does not refuse when the %s lookup fails", async (_name, lookup) => {
    getPrinterByLocationMock.mockResolvedValue(null);
    lookup.mockResolvedValue({ data: null, error: { message: "timeout" } });

    expect(await claimBridgeJob("loc-1")).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(claimJobMock).not.toHaveBeenCalled();
  });

  it("sweeps the booth and records the printer as seen on a heartbeat", async () => {
    getPrinterByLocationMock.mockResolvedValue({
      id: "printer-1",
      catalog_id: "niimbot-b1",
      connector: "bridge",
    });

    await bridgeHeartbeat("loc-1", true);

    expect(sweepLocationMock).toHaveBeenCalledWith("loc-1");
    expect(touchPrinterSeenMock).toHaveBeenCalledWith({
      id: "printer-1",
      catalog_id: "niimbot-b1",
      connector: "bridge",
    });
  });

  it("sweeps but does not mark the printer seen while none is paired", async () => {
    getPrinterByLocationMock.mockResolvedValue({
      id: "printer-1",
      catalog_id: "niimbot-b1",
      connector: "bridge",
    });

    await bridgeHeartbeat("loc-1", false);

    expect(sweepLocationMock).toHaveBeenCalledWith("loc-1");
    expect(touchPrinterSeenMock).not.toHaveBeenCalled();
  });

  it("ignores a heartbeat for a booth the vendor does not own", async () => {
    locationMaybeSingleMock.mockResolvedValue({ data: null, error: null });

    await bridgeHeartbeat("loc-9", true);

    expect(sweepLocationMock).not.toHaveBeenCalled();
  });

  it("does not mark a different printer online from a Bluetooth heartbeat", async () => {
    getPrinterByLocationMock.mockResolvedValue({
      id: "virtual",
      catalog_id: "virtual",
      connector: "virtual",
    });
    await bridgeHeartbeat("loc-1", true);
    expect(touchPrinterSeenMock).not.toHaveBeenCalled();
  });

  it("rejects pairing when a different printer is configured", async () => {
    getPrinterByLocationMock.mockResolvedValue({
      id: "virtual",
      catalog_id: "virtual",
      connector: "virtual",
    });
    expect(await ensureBridgePrinter("loc-1")).toMatchObject({
      success: false,
    });
    expect(createPrinterMock).not.toHaveBeenCalled();
  });

  it("creates the Bluetooth printer row once", async () => {
    getPrinterByLocationMock.mockResolvedValue(null);
    printerRowMock.mockResolvedValue({ data: null, error: null });
    getPrinterByLocationMock.mockResolvedValue(null);

    await ensureBridgePrinter("loc-1");

    expect(createPrinterMock).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      locationId: "loc-1",
      catalogId: "niimbot-b1",
    });
  });

  it("reuses the printer row on a later pairing", async () => {
    getPrinterByLocationMock.mockResolvedValue({
      id: "printer-1",
      catalog_id: "niimbot-b1",
      connector: "bridge",
    });

    await ensureBridgePrinter("loc-1");

    expect(createPrinterMock).not.toHaveBeenCalled();
  });

  it("does not create a printer row on a reconnect", async () => {
    getPrinterByLocationMock.mockResolvedValue(null);
    printerRowMock.mockResolvedValue({ data: null, error: null });

    expect(
      await ensureBridgePrinter("loc-1", { createIfMissing: false }),
    ).toEqual({
      success: false,
      error: "This booth has no Bluetooth printer set up.",
    });
    expect(createPrinterMock).not.toHaveBeenCalled();
  });

  it.each([
    ["booth", locationMaybeSingleMock],
    ["printer", printerRowMock],
  ])("says so when the %s cannot be checked", async (_name, lookup) => {
    getPrinterByLocationMock.mockResolvedValue(null);
    lookup.mockResolvedValue({ data: null, error: { message: "timeout" } });

    expect(await ensureBridgePrinter("loc-1")).toEqual({
      success: false,
      error: "Could not check this booth. Try again.",
    });
    expect(createPrinterMock).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "answers a heartbeat with a removed printer as refused (paired %s)",
    async (paired) => {
      getPrinterByLocationMock.mockResolvedValue(null);
      printerRowMock.mockResolvedValue({ data: null, error: null });

      expect(await bridgeHeartbeat("loc-1", paired)).toBe("refused");
      expect(touchPrinterSeenMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["booth", locationMaybeSingleMock],
    ["printer", printerRowMock],
  ])("is not a good beat when the %s lookup fails", async (_name, lookup) => {
    getPrinterByLocationMock.mockResolvedValue(null);
    lookup.mockResolvedValue({ data: null, error: { message: "timeout" } });

    expect(await bridgeHeartbeat("loc-1", true)).toBe("unavailable");
  });
});

it("rejects runtime print statuses and forged audit actions", async () => {
  updatePrintJobStatusMock.mockClear();
  insertMock.mockClear();
  expect(
    (await reportPrintResult("job-1", "queued" as never, ATTEMPT)).success,
  ).toBe(false);
  expect((await logBridgeEvent("admin_role_granted")).success).toBe(false);
  expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
  expect(insertMock).not.toHaveBeenCalled();
});

describe.each([
  ["signed out", { data: { user: null }, error: null }],
  [
    "auth server unavailable",
    { data: { user: null }, error: { name: "AuthRetryableFetchError" } },
  ],
])("bridge actions when %s", (_, answer) => {
  beforeEach(() => {
    getUserMock.mockReset().mockResolvedValue(answer);
    redirectMock.mockClear();
    legalMock.mockClear();
    for (const mock of [
      serviceFromMock,
      sessionFromMock,
      claimJobMock,
      sweepLocationMock,
      updatePrintJobStatusMock,
    ])
      mock.mockClear();
  });

  it.each([
    [
      "reportPrintResult",
      () => reportPrintResult("job-1", "printed", ATTEMPT),
      { success: false, error: "Could not confirm your sign-in." },
    ],
    [
      "logBridgeEvent",
      () => logBridgeEvent("printer_paired"),
      { success: false, error: "Could not confirm your sign-in." },
    ],
    [
      "claimBridgeJob",
      () => claimBridgeJob("loc-1"),
      { ok: false, reason: "unavailable" },
    ],
    ["bridgeHeartbeat", () => bridgeHeartbeat("loc-1", true), "unavailable"],
    [
      "ensureBridgePrinter",
      () => ensureBridgePrinter("loc-1"),
      { success: false, error: CHECK_FAILED_ERROR },
    ],
  ])("%s returns a value and touches nothing", async (_name, run, expected) => {
    expect(await run()).toEqual(expected);
    expect(redirectMock).not.toHaveBeenCalled();
    expect(legalMock).not.toHaveBeenCalled();
    expect(serviceFromMock).not.toHaveBeenCalled();
    expect(sessionFromMock).not.toHaveBeenCalled();
    expect(claimJobMock).not.toHaveBeenCalled();
    expect(sweepLocationMock).not.toHaveBeenCalled();
    expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
  });
});
