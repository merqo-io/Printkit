import { describe, it, expect, vi, beforeEach } from "vitest";

const existingMock = vi.fn();
const insertMock = vi.fn();
const rpcMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => {
    const query = { eq: () => query, maybeSingle: () => existingMock() };
    return Promise.resolve({
      rpc: rpcMock,
      from: () => ({ insert: insertMock, select: () => query }),
    });
  },
}));

// Holds deferred work, so a test can tell whether the response waited for it.
const deferred: (() => Promise<unknown>)[] = [];
vi.mock("@/lib/after-response", () => ({
  runAfterResponse: (_label: string, task: () => Promise<unknown>) => {
    deferred.push(task);
  },
}));
const flush = async () => {
  for (const task of deferred.splice(0)) await task();
};

const dispatchJobsMock = vi.fn();
vi.mock("@/lib/job-dispatch", () => ({
  dispatchJobs: (ids: string[]) => dispatchJobsMock(ids),
  sweepUnroutedJobs: () => Promise.resolve(),
}));
const notifyMock = vi.fn();
vi.mock("@/lib/kit-callback", () => ({
  notifyKitPrintStatus: (...args: unknown[]) => notifyMock(...args),
}));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: () => Promise.resolve([]),
  resolveActiveLocation: () => Promise.resolve(null),
  resolveLocationAlias: () => Promise.resolve(null),
}));
vi.mock("@/lib/vendor-entitlement", () => ({
  LABELS_NOT_ENTITLED: "labels_not_entitled",
  vendorHasLabelAccess: () => Promise.resolve(true),
}));

import { createPrintJob } from "./print-jobs";

const input = {
  vendorId: "vendor-1",
  payload: {},
  sourceKit: "qkit",
  sourceRef: "order-1",
};
const AT = "2026-10-09T00:00:00.000000+00:00";

beforeEach(() => {
  deferred.length = 0;
  dispatchJobsMock.mockReset();
  notifyMock.mockReset();
  existingMock.mockReset();
  insertMock.mockReset().mockReturnValue({
    select: () => ({
      single: () =>
        Promise.resolve({ data: null, error: { code: "23505", message: "" } }),
    }),
  });
  rpcMock.mockReset();
});

describe("a repeated single-label request", () => {
  it.each(["printed", "failed"])(
    "replays the %s callback and still answers 409",
    async (status) => {
      existingMock.mockResolvedValue({
        data: {
          status,
          job_type: "label",
          batch_id: null,
          source_kit: "qkit",
          source_ref: "order-1",
          sent_at: AT,
          requeued_at: null,
          created_at: AT,
        },
        error: null,
      });

      const result = await createPrintJob(input);
      await flush();

      expect(result).toMatchObject({ ok: false, status: 409 });
      expect(notifyMock).toHaveBeenCalledWith("qkit", "order-1", status, AT);
    },
  );

  it("says nothing while the job is still in flight", async () => {
    existingMock.mockResolvedValue({ data: { status: "sent" }, error: null });

    await createPrintJob(input);
    await flush();

    expect(notifyMock).not.toHaveBeenCalled();
  });
});

describe("a label batch request", () => {
  it("answers before anything is sent to the printer", async () => {
    rpcMock.mockImplementation((fn: string) =>
      Promise.resolve({
        data:
          fn === "create_label_batch"
            ? [{ id: "batch-1", job_ids: ["j1", "j2"] }]
            : [{ status: "queued" }],
        error: null,
      }),
    );

    const result = await createPrintJob({
      ...input,
      labels: [{ item_name: "a" }, { item_name: "b" }],
    });

    expect(result).toEqual({ ok: true, id: "batch-1" });
    expect(dispatchJobsMock).not.toHaveBeenCalled();
    await flush();
    expect(dispatchJobsMock).toHaveBeenCalledWith(["j1", "j2"]);
  });
});
