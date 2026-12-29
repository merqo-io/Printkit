import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: () => Promise.resolve({ user: { id: "vendor-1" } }),
}));
vi.mock("@/lib/print-jobs", () => ({ updatePrintJobStatus: vi.fn() }));
// Only reprintAllFailed uses these; reprint-all-actions.test.ts covers it.
vi.mock("@/lib/requeue", () => ({ requeueFailedJobs: vi.fn() }));
vi.mock("@/lib/reprint-all", () => ({ selectReprintable: vi.fn() }));

vi.mock("@/lib/vendor-entitlement", () => ({
  LABELS_UPGRADE_MESSAGE: "upgrade",
  vendorHasLabelAccess: vi.fn(),
}));

const dispatchJobMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/job-dispatch", () => ({
  dispatchJob: (...args: unknown[]) => dispatchJobMock(...args),
  dispatchJobs: async (ids: string[]) => {
    for (const id of ids) await dispatchJobMock(id);
  },
}));

const saveLocationAliasMock = vi.fn();
vi.mock("@/lib/print-locations", () => ({
  saveLocationAlias: (...args: unknown[]) => saveLocationAliasMock(...args),
}));

const JOB = "11111111-1111-4111-8111-111111111111";
const LOC = "22222222-2222-4222-8222-222222222222";

const updateMock = vi.fn();
const eqCalls: [string, unknown][] = [];

type Chain = {
  eq: (column: string, value: unknown) => Chain;
  is: (column: string, value: unknown) => Chain;
  select: (columns: string) => unknown;
};

function chain(select: (columns: string) => unknown): Chain {
  const c: Chain = {
    eq: (column, value) => {
      eqCalls.push([column, value]);
      return c;
    },
    is: () => c,
    select,
  };
  return c;
}

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({
      from: (table: string) =>
        table === "print_locations"
          ? {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    eq: (column: string, value: unknown) => {
                      eqCalls.push([column, value]);
                      return {
                        maybeSingle: () =>
                          Promise.resolve({ data: { id: LOC }, error: null }),
                      };
                    },
                  }),
                }),
              }),
            }
          : { update: updateMock },
    }),
}));

import { assignPrintLocation } from "./actions";

function mockAssign(row: Record<string, unknown> | null) {
  updateMock.mockImplementationOnce(() =>
    chain(() => ({
      maybeSingle: () => Promise.resolve({ data: row, error: null }),
    })),
  );
}

function mockReroute(result: { data: unknown; error: unknown }) {
  updateMock.mockImplementationOnce(() => chain(() => Promise.resolve(result)));
}

describe("assignPrintLocation learns the booth", () => {
  beforeEach(() => {
    updateMock.mockReset();
    dispatchJobMock.mockClear();
    saveLocationAliasMock.mockReset().mockResolvedValue(true);
    eqCalls.length = 0;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("saves the alias and reroutes other waiting jobs with the same ref", async () => {
    mockAssign({ id: JOB, source_kit: "qkit", location_ref: "booth-9" });
    mockReroute({ data: [{ id: "other-1" }, { id: "other-2" }], error: null });

    const result = await assignPrintLocation(JOB, LOC);

    expect(result).toEqual({ ok: true });
    expect(saveLocationAliasMock).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      sourceKit: "qkit",
      externalRef: "booth-9",
      locationId: LOC,
    });
    expect(updateMock).toHaveBeenLastCalledWith({
      location_id: LOC,
      requeued_at: expect.any(String),
    });
    expect(eqCalls).toContainEqual(["location_ref", "booth-9"]);
    expect(eqCalls).toContainEqual(["source_kit", "qkit"]);
    expect(dispatchJobMock).toHaveBeenCalledWith(JOB);
    expect(dispatchJobMock).toHaveBeenCalledWith("other-1");
    await vi.waitFor(() =>
      expect(dispatchJobMock).toHaveBeenCalledWith("other-2"),
    );
  });

  it("gives the whole batch one requeued_at, so creation order still decides", async () => {
    vi.useFakeTimers();
    mockAssign({ id: JOB, source_kit: "qkit", location_ref: "booth-9" });
    saveLocationAliasMock.mockImplementation(async () => {
      vi.advanceTimersByTime(1_000);
      return true;
    });
    mockReroute({ data: [{ id: "other-1" }], error: null });

    await assignPrintLocation(JOB, LOC);
    vi.useRealTimers();

    const [first, second] = updateMock.mock.calls.map(
      (c) => (c[0] as { requeued_at: string }).requeued_at,
    );
    expect(second).toBe(first);
  });

  it("only accepts an active booth", async () => {
    mockAssign({ id: JOB, source_kit: "qkit", location_ref: null });
    await assignPrintLocation(JOB, LOC);
    expect(eqCalls).toContainEqual(["active", true]);
  });

  it("learns nothing for a job that has no location_ref", async () => {
    mockAssign({ id: JOB, source_kit: "qkit", location_ref: null });
    const result = await assignPrintLocation(JOB, LOC);
    expect(result).toEqual({ ok: true });
    expect(saveLocationAliasMock).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it("skips the reroute when the alias could not be saved", async () => {
    saveLocationAliasMock.mockResolvedValue(false);
    mockAssign({ id: JOB, source_kit: "qkit", location_ref: "booth-9" });
    const result = await assignPrintLocation(JOB, LOC);
    expect(result).toEqual({ ok: true });
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it("still succeeds when the reroute query fails", async () => {
    mockAssign({ id: JOB, source_kit: "qkit", location_ref: "booth-9" });
    mockReroute({ data: null, error: { message: "boom" } });
    const result = await assignPrintLocation(JOB, LOC);
    expect(result).toEqual({ ok: true });
    expect(dispatchJobMock).toHaveBeenCalledTimes(1);
  });
});
