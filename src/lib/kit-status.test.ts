import { beforeEach, describe, expect, it, vi } from "vitest";

const sweepMock = vi.fn();
vi.mock("@/lib/job-dispatch", () => ({
  sweepVendorJobs: (...args: unknown[]) => sweepMock(...args),
}));

type Row = Record<string, unknown>;
type Result = { data: Row[] | null; error: { message: string } | null };

const calls: string[] = [];
let tables: Record<string, Row[]>;
let batchStatus: Record<string, Result>;
let failingTable: string | null;

// Applies the filters for real, so a dropped owner filter fails a test.
function query(table: string) {
  const filters: ((row: Row) => boolean)[] = [];
  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return builder;
    },
    is: (column: string, value: unknown) => {
      filters.push((row) => (row[column] ?? null) === value);
      return builder;
    },
    in: (column: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[column]));
      return builder;
    },
    then: (resolve: (result: Result) => unknown) => {
      calls.push(table);
      return resolve(
        failingTable === table
          ? { data: null, error: { message: "boom" } }
          : {
              data: tables[table].filter((row) => filters.every((f) => f(row))),
              error: null,
            },
      );
    },
  };
  return builder;
}

const rpcMock = vi.fn((_name: string, args: { p_batch_id: string }) =>
  Promise.resolve(batchStatus[args.p_batch_id]),
);
const clientMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => clientMock(),
}));

import { readOrderStatuses } from "./kit-status";

const VENDOR = "vendor-1";

function job(ref: string, extra: Row = {}): Row {
  return {
    vendor_id: VENDOR,
    source_kit: "qkit",
    source_ref: ref,
    job_type: "label",
    batch_id: null,
    status: "queued",
    failure_reason: null,
    sent_at: null,
    requeued_at: null,
    created_at: "2026-12-24T01:00:00.5+00:00",
    ...extra,
  };
}

function receipt(ref: string, extra: Row = {}): Row {
  return job(ref, { job_type: "receipt", ...extra });
}

function batch(id: string, ref: string, extra: Row = {}): Row {
  return {
    id,
    vendor_id: VENDOR,
    source_kit: "qkit",
    source_ref: ref,
    ...extra,
  };
}

function rpcRow(status: string): Result {
  return {
    data: [{ status, updated_at: "2026-12-24T03:00:00.123456+00:00" }],
    error: null,
  };
}

const read = (...refs: string[]) => readOrderStatuses("qkit", VENDOR, refs);
const unknown = (ref: string) => ({
  source_ref: ref,
  status: "unknown",
  attempt_at: null,
  failure_reason: null,
});

beforeEach(() => {
  calls.length = 0;
  tables = { print_batches: [], print_jobs: [] };
  batchStatus = {};
  failingTable = null;
  rpcMock.mockClear();
  sweepMock.mockReset().mockImplementation(async () => {
    calls.push("sweep");
  });
  clientMock.mockReset().mockResolvedValue({ from: query, rpc: rpcMock });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readOrderStatuses", () => {
  it("sweeps the vendor before reading", async () => {
    await read("a");

    expect(sweepMock).toHaveBeenCalledWith(VENDOR);
    expect(calls).toEqual(["sweep", "print_batches", "print_jobs"]);
  });

  it("maps a batch from label_batch_status, sent as queued", async () => {
    tables.print_batches = [batch("b1", "a"), batch("b2", "b")];
    batchStatus = { b1: rpcRow("sent"), b2: rpcRow("failed") };

    await expect(read("a", "b")).resolves.toEqual([
      {
        source_ref: "a",
        status: "queued",
        attempt_at: "2026-12-24T03:00:00.123456Z",
        failure_reason: null,
      },
      {
        source_ref: "b",
        status: "failed",
        attempt_at: "2026-12-24T03:00:00.123456Z",
        failure_reason: null,
      },
    ]);
    expect(calls.filter((c) => c === "print_batches")).toHaveLength(1);
  });

  it("takes a single label's attempt from sent_at, requeued_at, then created_at", async () => {
    tables.print_jobs = [
      job("sent", {
        status: "sent",
        sent_at: "2026-12-24T02:00:00+00:00",
        requeued_at: "2026-12-24T01:30:00+00:00",
      }),
      job("requeued", { requeued_at: "2026-12-24T01:30:00.25+00:00" }),
      job("new"),
      job("bad", { status: "failed", failure_reason: "unrouted" }),
      job("done", { status: "printed" }),
    ];

    const orders = await read("sent", "requeued", "new", "bad", "done");

    expect(orders?.map((o) => [o.status, o.attempt_at])).toEqual([
      ["queued", "2026-12-24T02:00:00.000000Z"],
      ["queued", "2026-12-24T01:30:00.250000Z"],
      ["queued", "2026-12-24T01:00:00.500000Z"],
      ["failed", "2026-12-24T01:00:00.500000Z"],
      ["printed", "2026-12-24T01:00:00.500000Z"],
    ]);
    expect(orders?.[3].failure_reason).toBe("unrouted");
  });

  it("fails a receipt if either copy failed, using that copy's attempt", async () => {
    tables.print_jobs = [
      receipt("r:customer", {
        status: "failed",
        failure_reason: "driver_error",
        sent_at: "2026-12-24T02:00:00+00:00",
      }),
      receipt("r:kitchen", {
        status: "printed",
        sent_at: "2026-12-24T04:00:00+00:00",
      }),
    ];

    await expect(read("r")).resolves.toEqual([
      {
        source_ref: "r",
        status: "failed",
        attempt_at: "2026-12-24T02:00:00.000000Z",
        failure_reason: "driver_error",
      },
    ]);
  });

  it("prints a receipt only when every existing copy printed", async () => {
    tables.print_jobs = [
      receipt("both:customer", {
        status: "printed",
        sent_at: "2026-12-24T04:00:00+00:00",
      }),
      receipt("both:kitchen", {
        status: "printed",
        sent_at: "2026-12-24T02:00:00+00:00",
      }),
      receipt("half:customer", {
        status: "printed",
        sent_at: "2026-12-24T04:00:00+00:00",
      }),
      receipt("half:kitchen", {
        status: "sent",
        sent_at: "2026-12-24T02:00:00+00:00",
      }),
      receipt("one:kitchen", { status: "printed" }),
    ];

    const orders = await read("both", "half", "one");

    expect(orders?.map((o) => [o.status, o.attempt_at])).toEqual([
      ["printed", "2026-12-24T04:00:00.000000Z"],
      ["queued", "2026-12-24T02:00:00.000000Z"],
      ["printed", "2026-12-24T01:00:00.500000Z"],
    ]);
  });

  it("prefers a batch over a single job, and that over a receipt pair", async () => {
    tables.print_batches = [batch("b1", "a")];
    batchStatus = { b1: rpcRow("printed") };
    tables.print_jobs = [
      job("a", { status: "failed" }),
      job("b", { status: "printed" }),
      receipt("b:customer", { status: "failed" }),
    ];

    const orders = await read("a", "b");

    expect(orders?.map((o) => o.status)).toEqual(["printed", "printed"]);
  });

  it("answers unknown for another vendor's or kit's ref", async () => {
    tables.print_batches = [
      batch("b1", "vb", { vendor_id: "vendor-2" }),
      batch("b2", "kb", { source_kit: "otherkit" }),
    ];
    tables.print_jobs = [
      job("vj", { vendor_id: "vendor-2" }),
      job("kj", { source_kit: "otherkit" }),
      receipt("vr:customer", { vendor_id: "vendor-2" }),
    ];
    const refs = ["vb", "kb", "vj", "kj", "vr"];

    await expect(read(...refs)).resolves.toEqual(refs.map(unknown));
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("answers a repeated ref once", async () => {
    await expect(read("a", "a")).resolves.toEqual([unknown("a")]);
  });

  it.each(["print_batches", "print_jobs"])(
    "returns null when the %s read fails",
    async (table) => {
      failingTable = table;

      await expect(read("a")).resolves.toBeNull();
    },
  );

  it.each([
    ["errors", { data: null, error: { message: "boom" } }],
    ["finds no row", { data: [], error: null }],
  ])("returns null when one batch status call %s", async (_name, result) => {
    tables.print_batches = [batch("b1", "a"), batch("b2", "b")];
    batchStatus = { b1: rpcRow("printed"), b2: result };

    await expect(read("a", "b")).resolves.toBeNull();
  });

  it("returns null when the client cannot be created", async () => {
    clientMock.mockRejectedValue(new Error("down"));

    await expect(read("a")).resolves.toBeNull();
  });
});
