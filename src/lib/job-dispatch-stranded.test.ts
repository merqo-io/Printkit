import { describe, it, expect, vi, beforeEach } from "vitest";

type Row = {
  id: string;
  status: string;
  created_at: string;
  requeued_at: string | null;
  sent_at: string | null;
  driver_ref: string | null;
  source_ref?: string;
  location_id?: string;
};

let rows: Row[] = [];
let sweeps = 0;
const rpcMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({
      rpc: rpcMock,
      from: () => ({
        select: () => ({
          in: () => Promise.resolve({ data: rows, error: null }),
          eq: (_column: string, value: string) => ({
            maybeSingle: () =>
              Promise.resolve({
                data: rows.find((r) => r.id === value) ?? null,
                error: null,
              }),
            in: () => ({
              gt: () => ({ order: () => ({ limit: async () => empty }) }),
              order: () => ({
                limit: async () => {
                  sweeps += 1;
                  return {
                    data: [...rows].sort((a, b) => a.id.localeCompare(b.id)),
                    error: null,
                  };
                },
              }),
            }),
          }),
        }),
      }),
    }),
}));
const empty = { data: [], error: null };

const updateStatusMock = vi.fn().mockResolvedValue({ ok: true });
vi.mock("@/lib/print-jobs", () => ({
  updatePrintJobStatus: (...args: unknown[]) => updateStatusMock(...args),
}));

vi.mock("@/lib/printers", () => ({
  getPrinterByLocation: () => Promise.resolve({ connector: "vendor_cloud" }),
}));

const sendMock = vi.fn();
const reconcileMock = vi.fn();
vi.mock("@/lib/connectors/vendor-cloud/service", () => ({
  sendVendorCloudJob: (...args: unknown[]) => sendMock(...args),
  reconcileVendorCloudJob: (...args: unknown[]) => reconcileMock(...args),
}));

import { sweepLocation, dispatchJobs } from "./job-dispatch";

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

function queued(id: string, ageMs: number, extra: Partial<Row> = {}): Row {
  return {
    id,
    status: "queued",
    created_at: ago(ageMs),
    requeued_at: null,
    sent_at: null,
    driver_ref: null,
    location_id: "loc-1",
    ...extra,
  };
}

function sent(id: string, ageMs: number): Row {
  return queued(id, ageMs, {
    status: "sent",
    sent_at: ago(ageMs),
    driver_ref: `ref-${id}`,
  });
}

const sentIds = () => sendMock.mock.calls.map((c) => (c[0] as Row).id);
const failedIds = () => updateStatusMock.mock.calls.map((c) => c[0] as string);

beforeEach(() => {
  rows = [];
  sweeps = 0;
  rpcMock
    .mockReset()
    .mockImplementation((_fn: string, args: { p_job_id: string }) =>
      Promise.resolve({ data: [{ id: args.p_job_id }], error: null }),
    );
  sendMock.mockReset().mockResolvedValue(undefined);
  reconcileMock.mockReset().mockResolvedValue(false);
  updateStatusMock.mockClear();
});

describe("sweepLocation stranded vendor_cloud jobs", () => {
  it("sends jobs past the grace period, oldest first, without recursing", async () => {
    rows = [queued("a", 120_000), queued("b", 300_000), queued("young", 5_000)];

    await sweepLocation("loc-1", { sendNow: true });

    expect(sentIds()).toEqual(["b", "a"]);
    expect(sweeps).toBe(1);
  });

  it("sends at most ten per sweep", async () => {
    rows = Array.from({ length: 15 }, (_, i) =>
      queued(`job-${String(i).padStart(2, "0")}`, 600_000 - i * 1_000),
    );

    await sweepLocation("loc-1", { sendNow: true });

    expect(sentIds()).toHaveLength(10);
    expect(sentIds()[0]).toBe("job-00");
  });

  it("leaves the queue alone while another sender is working", async () => {
    rows = [queued("a", 120_000), sent("b", 2_000)];

    await sweepLocation("loc-1", { sendNow: true });

    expect(sendMock).not.toHaveBeenCalled();
  });
});

describe("sweepLocation sent vendor_cloud jobs", () => {
  it("asks about the oldest ten and times out none it did not ask about", async () => {
    // Ids ascend as age falls, so id order would pick the youngest ten.
    rows = Array.from({ length: 12 }, (_, i) =>
      sent(`job-${String(i).padStart(2, "0")}`, 400_000 + i * 10_000),
    );

    await sweepLocation("loc-1");

    const asked = reconcileMock.mock.calls.map((c) => (c[0] as Row).id);
    expect(asked[0]).toBe("job-11");
    expect(asked).toHaveLength(10);
    expect(failedIds().sort()).toEqual([...asked].sort());
  });

  it("fails an unasked job once it passes the hard upper age", async () => {
    rows = Array.from({ length: 11 }, (_, i) =>
      sent(`job-${String(i).padStart(2, "0")}`, 4_000_000 + i * 1_000),
    );

    await sweepLocation("loc-1");

    expect(failedIds()).toContain("job-00");
    expect(failedIds()).toHaveLength(11);
  });
});

describe("dispatchJobs", () => {
  it("sends one at a time in label order and sweeps the location once", async () => {
    const created = "2026-10-09T00:00:00.000000+00:00";
    const label = (id: string, n: number) =>
      queued(id, 0, {
        created_at: created.replace("000000", `00000${n}`),
        source_ref: `b:label:${n}`,
      });
    rows = [label("x", 3), label("y", 1), label("z", 2)];
    let active = 0;
    let overlapped = false;
    sendMock.mockImplementation(async () => {
      overlapped ||= active > 0;
      active += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
    });

    await dispatchJobs(["x", "y", "z"]);

    expect(sentIds()).toEqual(["y", "z", "x"]);
    expect(overlapped).toBe(false);
    expect(sweeps).toBe(1);
  });

  it("carries on after one job fails", async () => {
    rows = [queued("a", 2_000), queued("b", 1_000)];
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    sendMock.mockRejectedValueOnce(new Error("boom"));

    await dispatchJobs(["a", "b"]);

    expect(sentIds()).toEqual(["a", "b"]);
  });
});
