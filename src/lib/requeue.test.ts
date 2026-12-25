import { describe, it, expect, vi, beforeEach } from "vitest";

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  writes: [] as { table: string; op: string; values: unknown }[],
  failing: new Set<string>(),
  batchCalls: 0,
  // Stand in for a printer or a second call acting around the requeue write.
  beforeRequeue: null as (() => void) | null,
  afterRequeue: null as (() => void) | null,
}));

// Enough of the query builder to make the filters on a write count.
vi.mock("@/lib/supabase/server", () => {
  function from(table: string) {
    const filters: ((row: Row) => boolean)[] = [];
    let update: Row | null = null;
    let single = false;
    const run = () => {
      const op = update ? "update" : "select";
      if (db.failing.has(`${op}:${table}`))
        return { data: null, error: { message: "boom" } };
      const requeue = update?.status === "queued";
      if (requeue) db.beforeRequeue?.();
      const rows = db.tables[table].filter((row) =>
        filters.every((f) => f(row)),
      );
      if (update) {
        db.writes.push({ table, op, values: update });
        for (const row of rows) Object.assign(row, update);
      }
      const copies = rows.map((row) => ({ ...row }));
      if (requeue) db.afterRequeue?.();
      return { data: single ? (copies[0] ?? null) : copies, error: null };
    };
    const query = {
      select: () => query,
      order: () => query,
      update: (values: Row) => ((update = values), query),
      insert: (values: Row) => {
        db.writes.push({ table, op: "insert", values });
        return Promise.resolve({ error: null });
      },
      eq: (column: string, value: unknown) => (
        filters.push((row) => row[column] === value),
        query
      ),
      in: (column: string, values: unknown[]) => (
        filters.push((row) => values.includes(row[column])),
        query
      ),
      maybeSingle: () => ((single = true), query),
      then: (resolve: (value: unknown) => unknown) => resolve(run()),
    };
    return query;
  }
  // Mirrors printkit.label_batch_status.
  function rpc(_name: string, args: { p_batch_id: string }) {
    db.batchCalls += 1;
    if (db.failing.has("rpc"))
      return Promise.resolve({ data: null, error: { message: "boom" } });
    const batch = db.tables.print_batches.find(
      (b) => b.id === args.p_batch_id,
    )!;
    const children = db.tables.print_jobs.filter(
      (j) => j.batch_id === batch.id,
    );
    let next = "queued";
    if (children.some((j) => j.status === "failed")) next = "failed";
    else if (children.every((j) => j.status === "printed")) next = "printed";
    if (batch.status !== next) {
      batch.status = next;
      batch.updated_at = "2026-12-24T10:00:00.123456+00:00";
    }
    return Promise.resolve({ data: [{ ...batch }], error: null });
  }
  return { createServiceClient: () => Promise.resolve({ from, rpc }) };
});

const notifyMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/kit-callback", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/kit-callback")>()),
  notifyKitPrintStatus: (...args: unknown[]) => notifyMock(...args),
}));

const dispatchMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/job-dispatch", () => ({
  dispatchJobs: (...args: unknown[]) => dispatchMock(...args),
  sweepUnroutedJobs: vi.fn(),
}));

const resolveActiveMock = vi.fn();
const resolveAliasMock = vi.fn();
vi.mock("@/lib/print-locations", () => ({
  resolveActiveLocation: (...args: unknown[]) => resolveActiveMock(...args),
  resolveLocationAlias: (...args: unknown[]) => resolveAliasMock(...args),
  listActiveLocations: vi.fn(),
}));

const accessMock = vi.fn();
vi.mock("@/lib/vendor-entitlement", () => ({
  LABELS_NOT_ENTITLED: "labels_not_entitled",
  vendorHasLabelAccess: (...args: unknown[]) => accessMock(...args),
}));

import { requeueFailedJobs, requeueOrder } from "./requeue";

const OLD = "2026-12-24T09:00:00.000001+00:00";

function job(id: string, status: string, extra: Row = {}): Row {
  return {
    id,
    vendor_id: "vendor-1",
    source_kit: "qkit",
    source_ref: `batch-1:label:${id}`,
    job_type: "label",
    batch_id: null,
    status,
    failure_reason: status === "failed" ? "driver_error" : null,
    payload: { item_name: "Kopi" },
    location_id: "booth-1",
    sent_at: status === "queued" ? null : OLD,
    requeued_at: null,
    driver_ref: status === "queued" ? null : "ref",
    created_at: OLD,
    ...extra,
  };
}

function seedBatch(jobs: Row[], status = "failed") {
  db.tables.print_batches = [
    {
      id: "batch-1",
      vendor_id: "vendor-1",
      source_kit: "qkit",
      source_ref: "order-1",
      status,
      updated_at: OLD,
    },
  ];
  db.tables.print_jobs = jobs.map((j) => ({ ...j, batch_id: "batch-1" }));
}

const row = (id: string) => db.tables.print_jobs.find((j) => j.id === id)!;
const audits = () => db.writes.filter((w) => w.table === "admin_audit");
const input = {
  vendorId: "vendor-1",
  sourceKit: "qkit",
  sourceRef: "order-1",
};

beforeEach(() => {
  db.tables = {
    print_batches: [],
    print_jobs: [],
    print_locations: [{ id: "booth-1", vendor_id: "vendor-1", active: true }],
  };
  db.writes = [];
  db.failing.clear();
  db.batchCalls = 0;
  db.beforeRequeue = null;
  db.afterRequeue = null;
  notifyMock.mockClear();
  dispatchMock.mockClear();
  accessMock.mockReset().mockResolvedValue(true);
  resolveActiveMock.mockReset().mockResolvedValue(null);
  resolveAliasMock.mockReset().mockResolvedValue(null);
});

describe("requeueOrder on a label batch", () => {
  it("requeues only the failed labels, together, with one batch status call", async () => {
    seedBatch([
      job("1", "printed"),
      job("2", "failed"),
      job("3", "sent"),
      job("4", "queued"),
      job("5", "failed", { failure_reason: "cancelled" }),
    ]);
    const untouched = ["1", "3", "4"].map((id) => ({ ...row(id) }));

    const result = await requeueOrder(input);

    expect(result).toEqual({
      ok: true,
      id: "batch-1",
      status: "queued",
      requeued: 2,
      attemptAt: "2026-12-24T10:00:00.123456Z",
    });
    expect(["1", "3", "4"].map(row)).toEqual(untouched);
    for (const id of ["2", "5"]) {
      expect(row(id)).toMatchObject({
        status: "queued",
        failure_reason: null,
        sent_at: null,
        driver_ref: null,
      });
    }
    expect(row("2").requeued_at).toBe(row("5").requeued_at);
    expect(db.writes.filter((w) => w.op === "update")).toHaveLength(1);
    expect(db.batchCalls).toBe(1);
    expect(notifyMock).not.toHaveBeenCalled();
    expect(dispatchMock).toHaveBeenCalledWith(["2", "5"]);
    expect(audits()).toHaveLength(1);
    expect(audits()[0].values).toEqual({
      admin_id: "vendor-1",
      action: "manual_reprint_triggered",
      target_id: "batch-1",
      detail: { source: "kit", kit: "qkit", requeued: 2 },
    });
  });

  it("matches nothing the second time", async () => {
    seedBatch([job("1", "failed"), job("2", "printed")]);
    await requeueOrder(input);
    db.batchCalls = 0;

    const again = await requeueOrder(input);

    expect(again).toMatchObject({ ok: true, status: "queued", requeued: 0 });
    expect(db.batchCalls).toBe(1);
    expect(audits()).toHaveLength(1);
    expect(dispatchMock).toHaveBeenCalledTimes(1);
  });

  it("reports printed and writes nothing when every label printed", async () => {
    seedBatch([job("1", "printed"), job("2", "printed")], "printed");

    const result = await requeueOrder(input);

    expect(result).toMatchObject({
      status: "printed",
      requeued: 0,
      attemptAt: "2026-12-24T09:00:00.000001Z",
    });
    expect(db.writes).toEqual([]);
    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it("requeues the labels whose payload survived the purge", async () => {
    seedBatch([job("1", "failed", { payload: {} }), job("2", "failed")]);

    const result = await requeueOrder(input);

    expect(result).toMatchObject({ ok: true, requeued: 1 });
    expect(row("1").status).toBe("failed");
    // The batch still reads failed, which the kit has already been told.
    expect(notifyMock).not.toHaveBeenCalled();
  });

  it("answers 503 when the batch status cannot be read after the write", async () => {
    seedBatch([job("1", "failed")]);
    db.failing.add("rpc");

    expect(await requeueOrder(input)).toMatchObject({ status: 503 });
    expect(dispatchMock).toHaveBeenCalledWith(["1"]);
    expect(audits()).toHaveLength(1);
  });
});

describe("requeueOrder refusals", () => {
  it.each([
    ["another vendor's", { vendorId: "vendor-2" }],
    ["another kit's", { sourceKit: "otherkit" }],
    ["an unknown", { sourceRef: "order-9" }],
  ])("answers 404 for %s order", async (_name, other) => {
    seedBatch([job("1", "failed")]);

    expect(await requeueOrder({ ...input, ...other })).toEqual({
      ok: false,
      status: 404,
      error: "Order not found",
      code: "order_not_found",
    });
    expect(db.writes).toEqual([]);
  });

  it.each([
    [false, 403],
    [null, 503],
  ])("writes nothing when access is %s", async (access, status) => {
    seedBatch([job("1", "failed", { location_id: null })]);
    accessMock.mockResolvedValue(access);

    expect(await requeueOrder(input)).toMatchObject({ ok: false, status });
    expect(db.writes).toEqual([]);
  });

  it("answers 410 when every failed label was purged", async () => {
    seedBatch([job("1", "failed", { payload: {} }), job("2", "printed")]);

    expect(await requeueOrder(input)).toMatchObject({
      status: 410,
      code: "payload_expired",
    });
    expect(db.writes).toEqual([]);
  });

  it.each([
    "select:print_batches",
    "select:print_jobs",
    "select:print_locations",
    "update:print_jobs",
  ])("answers 503, not 404, when %s fails", async (failure) => {
    seedBatch([job("1", "failed")]);
    db.failing.add(failure);

    expect(await requeueOrder(input)).toMatchObject({ status: 503 });
    expect(dispatchMock).not.toHaveBeenCalled();
  });
});

describe("requeueOrder routing", () => {
  const stranded = () => seedBatch([job("1", "failed", { location_id: null })]);

  it("uses the booth named by location_ref", async () => {
    stranded();
    db.tables.print_locations.push({
      id: "booth-2",
      vendor_id: "vendor-1",
      active: true,
    });
    resolveActiveMock.mockResolvedValue({
      id: "booth-2",
      vendorId: "vendor-1",
    });

    await requeueOrder({ ...input, locationRef: "qkit-booth" });

    expect(row("1")).toMatchObject({
      status: "queued",
      location_id: "booth-2",
    });
  });

  it("falls back to the single active booth for an inactive one", async () => {
    seedBatch([job("1", "failed", { location_id: "gone" })]);

    await requeueOrder(input);

    expect(row("1").location_id).toBe("booth-1");
  });

  it("leaves the job unrouted when there are several booths", async () => {
    stranded();
    db.tables.print_locations.push({
      id: "booth-2",
      vendor_id: "vendor-1",
      active: true,
    });

    await requeueOrder(input);

    expect(row("1")).toMatchObject({ status: "queued", location_id: null });
  });
});

describe("requeueOrder on single labels and receipts", () => {
  it("requeues a single label and stamps the attempt with requeued_at", async () => {
    db.tables.print_jobs = [job("j1", "failed", { source_ref: "order-1" })];

    const result = await requeueOrder(input);

    const written = String(row("j1").requeued_at);
    expect(result).toEqual({
      ok: true,
      id: "j1",
      status: "queued",
      requeued: 1,
      attemptAt: written.replace("Z", "000Z"),
    });
    expect(db.batchCalls).toBe(0);
    expect(notifyMock).not.toHaveBeenCalled();
    expect(audits()[0].values).toMatchObject({ target_id: "j1" });
  });

  it("reports a printed single label without reprinting it", async () => {
    db.tables.print_jobs = [job("j1", "printed", { source_ref: "order-1" })];

    expect(await requeueOrder(input)).toMatchObject({
      status: "printed",
      requeued: 0,
      attemptAt: "2026-12-24T09:00:00.000001Z",
    });
    expect(row("j1").status).toBe("printed");
  });

  it("requeues only the failed copy of a receipt pair", async () => {
    db.tables.print_jobs = [
      job("k", "failed", {
        source_ref: "order-1:kitchen",
        job_type: "receipt",
      }),
      job("c", "printed", {
        source_ref: "order-1:customer",
        job_type: "receipt",
      }),
    ];

    const result = await requeueOrder(input);

    expect(result).toMatchObject({ ok: true, id: "c", requeued: 1 });
    expect(row("c").status).toBe("printed");
    expect(row("k").status).toBe("queued");
  });
});

const SHAPES = [
  ["a label batch", () => seedBatch([job("1", "failed")])],
  [
    "a single label",
    () => {
      db.tables.print_jobs = [job("1", "failed", { source_ref: "order-1" })];
    },
  ],
  [
    "a receipt pair",
    () => {
      db.tables.print_jobs = (["customer", "kitchen"] as const).map((copy, i) =>
        job(String(i + 1), "failed", {
          source_ref: `order-1:${copy}`,
          job_type: "receipt",
        }),
      );
    },
  ],
] as const;

const setAll = (values: Row) => () => {
  for (const j of db.tables.print_jobs) Object.assign(j, values);
};

describe.each(SHAPES)("requeueOrder racing on %s", (_name, seed) => {
  it.each([
    ["sent", "queued"],
    ["printed", "printed"],
    // Another requeue call won.
    ["queued", "queued"],
  ])("leaves a row that became %s alone", async (raced, answer) => {
    seed();
    let after: Row[] = [];
    db.beforeRequeue = () => {
      setAll({ status: raced })();
      after = db.tables.print_jobs.map((j) => ({ ...j }));
    };

    const result = await requeueOrder(input);

    expect(result).toMatchObject({ ok: true, status: answer, requeued: 0 });
    expect(db.tables.print_jobs).toEqual(after);
    expect(dispatchMock).not.toHaveBeenCalled();
    expect(audits()).toEqual([]);
  });

  it("writes nothing for another vendor's job ids", async () => {
    seed();
    const before = db.tables.print_jobs.map((j) => ({ ...j }));

    const outcome = await requeueFailedJobs(
      "vendor-2",
      before.map((j) => String(j.id)),
    );

    expect(outcome?.jobIds).toEqual([]);
    expect(db.tables.print_jobs).toEqual(before);
  });

  it("answers 503 when another call's requeue has already failed again", async () => {
    seed();
    db.beforeRequeue = setAll({ status: "queued" });
    db.afterRequeue = setAll({ status: "failed" });

    expect(await requeueOrder(input)).toMatchObject({ status: 503 });
    expect(dispatchMock).not.toHaveBeenCalled();
  });
});

it("answers 503 when a requeued label fails again before the batch is read", async () => {
  seedBatch([job("1", "failed"), job("2", "failed")]);
  db.afterRequeue = () => {
    row("1").status = "failed";
  };

  expect(await requeueOrder(input)).toMatchObject({ status: 503 });
  expect(dispatchMock).toHaveBeenCalledWith(["1", "2"]);
  expect(audits()).toHaveLength(1);
  expect(notifyMock).not.toHaveBeenCalled();
});

describe("requeueOrder when the booth lookup fails", () => {
  const stranded = () =>
    seedBatch([job("1", "failed", { location_id: "gone" })]);

  it.each([
    ["location", resolveActiveMock],
    ["alias", resolveAliasMock],
  ])("answers 503 before any write on a %s error", async (_name, lookup) => {
    stranded();
    lookup.mockRejectedValue(new Error("boom"));

    const result = await requeueOrder({ ...input, locationRef: "qkit-booth" });

    expect(result).toMatchObject({ status: 503 });
    expect(db.writes).toEqual([]);
    expect(row("1").location_id).toBe("gone");
  });

  it("leaves the job unrouted when the lookup finds no booth", async () => {
    stranded();
    db.tables.print_locations = [];

    await requeueOrder({ ...input, locationRef: "qkit-booth" });

    expect(resolveAliasMock).toHaveBeenCalledWith(
      "vendor-1",
      "qkit",
      "qkit-booth",
      { throwOnError: true },
    );
    expect(row("1")).toMatchObject({ status: "queued", location_id: null });
  });
});
