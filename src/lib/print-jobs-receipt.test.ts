import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  insert: vi.fn(),
  existing: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({
      from: () => ({
        insert: (rows: unknown) => ({
          select: () => state.insert(rows),
        }),
        select: () => {
          const chain = {
            eq: () => chain,
            in: () => state.existing(),
          };
          return chain;
        },
      }),
    }),
}));

const dispatchJobMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/lib/job-dispatch", () => ({
  dispatchJob: dispatchJobMock,
  dispatchJobs: async (ids: string[]) => {
    for (const id of ids) await dispatchJobMock(id);
  },
  sweepUnroutedJobs: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/kit-callback", () => ({ notifyKitPrintStatus: vi.fn() }));
vi.mock("@/lib/ops-events", () => ({ recordOpsEvent: vi.fn() }));
vi.mock("@/lib/print-locations", () => ({
  resolveActiveLocation: vi.fn(),
  listActiveLocations: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/vendor-entitlement", () => ({
  LABELS_NOT_ENTITLED: "labels_not_entitled",
  vendorHasLabelAccess: vi.fn().mockResolvedValue(true),
}));

import { createPrintJob } from "./print-jobs";
import { receiptJobPayload } from "./receipt-job";

const order = {
  _printkit_receipt: "v1" as const,
  order_number: "A1",
  items: [{ name: "Chicken rice", qty: 1, price: 4 }],
  total: 4,
};

const input = {
  vendorId: "vendor-1",
  payload: order as Record<string, unknown>,
  sourceKit: "qkit",
  sourceRef: "ord-1",
  jobType: "receipt",
};

const pair = [
  { id: "job-c", source_ref: "ord-1:customer" },
  { id: "job-k", source_ref: "ord-1:kitchen" },
];

beforeEach(() => {
  state.insert.mockReset();
  state.existing.mockReset();
  dispatchJobMock.mockClear();
});

describe("createPrintJob receipts", () => {
  it("inserts a customer and a kitchen job and dispatches both", async () => {
    state.insert.mockResolvedValue({ data: pair, error: null });

    const result = await createPrintJob(input);

    expect(result).toEqual({
      ok: true,
      id: "job-c",
      jobIds: { customer: "job-c", kitchen: "job-k" },
      replayed: false,
    });
    const rows = (
      state.insert.mock.calls[0][0] as { source_ref: string }[]
    ).map((r) => r.source_ref);
    expect(rows).toEqual(["ord-1:customer", "ord-1:kitchen"]);
    expect(dispatchJobMock).toHaveBeenCalledTimes(2);
  });

  it("stores the variant in each payload", async () => {
    state.insert.mockResolvedValue({ data: pair, error: null });
    await createPrintJob(input);
    const rows = state.insert.mock.calls[0][0] as {
      job_type: string;
      payload: { variant: string };
    }[];
    expect(rows.map((r) => [r.job_type, r.payload.variant])).toEqual([
      ["receipt", "customer"],
      ["receipt", "kitchen"],
    ]);
  });

  it("rejects a bad receipt payload with 422 before writing", async () => {
    const result = await createPrintJob({ ...input, payload: { items: [] } });
    expect(result).toMatchObject({ ok: false, status: 422 });
    expect(state.insert).not.toHaveBeenCalled();
  });

  it("returns the same pair for an identical retry", async () => {
    state.insert.mockResolvedValue({ data: null, error: { code: "23505" } });
    state.existing.mockResolvedValue({
      data: pair.map((row, i) => ({
        ...row,
        payload: receiptJobPayload(order, i === 0 ? "customer" : "kitchen"),
      })),
      error: null,
    });

    const result = await createPrintJob(input);

    expect(result).toMatchObject({
      ok: true,
      id: "job-c",
      replayed: true,
      jobIds: { customer: "job-c", kitchen: "job-k" },
    });
  });

  it("answers 422 when the retried order changed", async () => {
    state.insert.mockResolvedValue({ data: null, error: { code: "23505" } });
    state.existing.mockResolvedValue({
      data: pair.map((row, i) => ({
        ...row,
        payload: receiptJobPayload(
          { ...order, total: 9 },
          i === 0 ? "customer" : "kitchen",
        ),
      })),
      error: null,
    });

    expect(await createPrintJob(input)).toMatchObject({
      ok: false,
      status: 422,
    });
  });

  it("answers 409 when only one copy exists", async () => {
    state.insert.mockResolvedValue({ data: null, error: { code: "23505" } });
    state.existing.mockResolvedValue({
      data: [{ ...pair[0], payload: receiptJobPayload(order, "customer") }],
      error: null,
    });

    expect(await createPrintJob(input)).toMatchObject({
      ok: false,
      status: 409,
    });
  });

  it("maps an unknown vendor to 400 and other failures to 500", async () => {
    state.insert.mockResolvedValue({ data: null, error: { code: "23503" } });
    expect(await createPrintJob(input)).toMatchObject({ status: 400 });

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    state.insert.mockResolvedValue({
      data: null,
      error: { code: "XX000", message: "boom" },
    });
    expect(await createPrintJob(input)).toMatchObject({ status: 500 });
    spy.mockRestore();
  });

  it("fails when the inserted rows do not include both copies", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    state.insert.mockResolvedValue({ data: [pair[0]], error: null });
    expect(await createPrintJob(input)).toMatchObject({
      ok: false,
      status: 500,
    });
    expect(spy).toHaveBeenCalledWith(
      "insertReceiptPair result incomplete",
      "rows=1 customer=true kitchen=false",
    );
    spy.mockRestore();
  });
});
