import { describe, it, expect, vi, beforeEach } from "vitest";

type Row = {
  id: string;
  status: string;
  created_at: string;
  requeued_at: string | null;
  sent_at: string | null;
  driver_ref: string | null;
  source_ref: string;
  location_id: string;
};

let rows: Row[] = [];

type Fault = "error" | "throw" | null;
// Decides whether the drain's in-flight read or claim release goes wrong.
let fault: ((query: "in-flight" | "release") => Fault) | null = null;

// Enough of the query builder for job-dispatch, over the rows above.
function table() {
  const filters: ((row: Row) => boolean)[] = [];
  let patch: Partial<Row> | null = null;
  let inFlight = false;
  const run = () => {
    const found = rows.filter((row) => filters.every((f) => f(row)));
    if (patch) for (const row of found) Object.assign(row, patch);
    return found.map((row) => ({ ...row }));
  };
  const get = (row: Row, column: string) => row[column as keyof Row];
  const query = {
    select: () => query,
    order: (column: string) => {
      if (column === "id") rows.sort((a, b) => a.id.localeCompare(b.id));
      return query;
    },
    limit: () => query,
    update: (values: Partial<Row>) => {
      patch = values;
      return query;
    },
    eq: (column: string, value: string) => {
      filters.push((row) => get(row, column) === value);
      return query;
    },
    is: (column: string, value: null) => {
      filters.push((row) => get(row, column) === value);
      return query;
    },
    gt: (column: string, value: string) => {
      inFlight ||= column === "sent_at";
      filters.push((row) => String(get(row, column) ?? "") > value);
      return query;
    },
    in: (column: string, values: string[]) => {
      filters.push((row) => values.includes(String(get(row, column))));
      return query;
    },
    then: (
      resolve: (value: {
        data: Row[] | null;
        error: { message: string } | null;
      }) => void,
      reject: (reason: Error) => void,
    ) => {
      let kind: "in-flight" | "release" | null = inFlight ? "in-flight" : null;
      if (patch) kind = "release";
      const failure = kind && fault?.(kind);
      if (failure === "throw") return reject(new Error("socket hang up"));
      if (failure)
        return resolve({ data: null, error: { message: "timeout" } });
      return resolve({ data: run(), error: null });
    },
  };
  return query;
}

const rpcMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => Promise.resolve({ rpc: rpcMock, from: table }),
}));

const background: Promise<unknown>[] = [];
vi.mock("@/lib/after-response", () => ({
  runAfterResponse: (_label: string, task: () => Promise<unknown>) => {
    background.push(task());
  },
}));
async function settle() {
  while (background.length) await Promise.all(background.splice(0));
}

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
  sendVendorCloudJob: (job: { id: string }) => sendMock(job),
  reconcileVendorCloudJob: (...args: unknown[]) => reconcileMock(...args),
}));

import { sweepLocation, dispatchJobs } from "./job-dispatch";

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const row = (id: string) => rows.find((r) => r.id === id) as Row;

function queued(id: string, ageMs: number, extra: Partial<Row> = {}): Row {
  return {
    id,
    status: "queued",
    created_at: ago(ageMs),
    requeued_at: null,
    sent_at: null,
    driver_ref: null,
    source_ref: id,
    location_id: "loc-1",
    ...extra,
  };
}

function backlog(count: number): Row[] {
  return Array.from({ length: count }, (_, i) =>
    queued(`job-${String(i).padStart(2, "0")}`, 600_000 - i * 1_000),
  );
}

let claimError: { message: string } | null = null;
let sends: string[] = [];
let active = 0;
let overlapped = false;
let duringSend: ((id: string) => Promise<void>) | null = null;

// A send stores the maker's id, and a fast callback marks the job printed.
async function accept(job: { id: string }): Promise<boolean> {
  overlapped ||= active > 0;
  active += 1;
  sends.push(job.id);
  await new Promise((resolve) => setTimeout(resolve, 3));
  await duringSend?.(job.id);
  Object.assign(row(job.id), { status: "printed", driver_ref: "ref" });
  active -= 1;
  return true;
}

beforeEach(() => {
  rows = [];
  sends = [];
  claimError = null;
  fault = null;
  active = 0;
  overlapped = false;
  duringSend = null;
  background.length = 0;
  rpcMock
    .mockReset()
    .mockImplementation((_fn: string, args: { p_job_id: string }) => {
      const job = row(args.p_job_id);
      if (claimError) return Promise.resolve({ data: null, error: claimError });
      if (job.status !== "queued")
        return Promise.resolve({ data: [], error: null });
      Object.assign(job, { status: "sent", sent_at: ago(0) });
      return Promise.resolve({ data: [{ ...job }], error: null });
    });
  sendMock.mockReset().mockImplementation(accept);
  reconcileMock.mockReset().mockResolvedValue(false);
  updateStatusMock.mockClear();
});

const inOrder = (list: Row[]) => list.map((r) => r.id);

describe("vendor_cloud drain", () => {
  it("stays the only sender when sweeps arrive during a long batch", async () => {
    rows = backlog(6);
    const expected = inOrder(rows);
    duringSend = () => sweepLocation("loc-1");

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual(expected);
    expect(overlapped).toBe(false);
  });

  it("lets only one of two racing drains send", async () => {
    rows = backlog(5);
    const expected = inOrder(rows);

    await Promise.all([sweepLocation("loc-1"), sweepLocation("loc-1")]);
    await settle();

    expect(sends).toEqual(expected);
    expect(overlapped).toBe(false);
  });

  // Another drain claims `rival` in the instant before this one's claim.
  function rivalClaims(rival: Row, finishesAfterMs?: number) {
    const claim = rpcMock.getMockImplementation() as (
      fn: string,
      args: unknown,
    ) => Promise<unknown>;
    rpcMock.mockImplementationOnce((fn: string, args: unknown) => {
      rows.push(rival);
      if (finishesAfterMs !== undefined)
        setTimeout(() => {
          rival.driver_ref = "ref-rival";
        }, finishesAfterMs);
      return claim(fn, args);
    });
  }
  const rival = (ageMs: number, sentAgoMs: number) =>
    queued("rival", ageMs, { status: "sent", sent_at: ago(sentAgoMs) });

  it("gives way to a rival that claimed first, even one later in the queue", async () => {
    rows = [queued("mine", 5_000)];
    rivalClaims(rival(1_000, 50));

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual([]);
    expect(row("mine")).toMatchObject({ status: "queued", sent_at: null });
  });

  it("keeps its claim when the rival claimed later", async () => {
    rows = [queued("mine", 1_000)];
    rivalClaims(rival(5_000, -1_000));

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual(["mine"]);
  });

  it.each([
    ["a-rival", [], "queued"],
    ["z-rival", ["mine"], "printed"],
  ])(
    "breaks a claim-time tie by id against %s",
    async (id, expected, status) => {
      rows = [queued("mine", 1_000)];
      const claim = rpcMock.getMockImplementation() as (
        fn: string,
        args: unknown,
      ) => Promise<unknown>;
      rpcMock.mockImplementationOnce(async (fn: string, args: unknown) => {
        const result = await claim(fn, args);
        const { sent_at } = row("mine");
        rows.push(queued(id, 5_000, { status: "sent", sent_at }));
        return result;
      });

      await sweepLocation("loc-1");
      await settle();

      expect(sends).toEqual(expected);
      expect(row("mine").status).toBe(status);
    },
  );

  it("gives the job back and stops when the check after a claim fails", async () => {
    rows = backlog(2);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let reads = 0;
    // The first read is the one before the claim.
    fault = (query) =>
      query === "in-flight" && ++reads === 2 ? "error" : null;

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual([]);
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(row("job-00")).toMatchObject({ status: "queued", sent_at: null });
  });

  it.each(["error", "throw"] as const)(
    "retries a release that fails once by %s",
    async (failure) => {
      rows = [queued("mine", 5_000)];
      rivalClaims(rival(1_000, 50));
      let releases = 0;
      fault = (query) =>
        query === "release" && ++releases === 1 ? failure : null;

      await sweepLocation("loc-1");
      await settle();

      expect(releases).toBe(2);
      expect(row("mine")).toMatchObject({ status: "queued", sent_at: null });
    },
  );

  it("logs a release only when the retry fails too", async () => {
    rows = [queued("mine", 5_000)];
    rivalClaims(rival(1_000, 50));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    log.mockClear();
    let releases = 0;
    fault = (query) => {
      if (query !== "release") return null;
      releases += 1;
      return "error";
    };

    await sweepLocation("loc-1");
    await settle();

    expect(releases).toBe(2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(row("mine").status).toBe("sent");
    expect(sends).toEqual([]);
  });

  it("stops between sends once the time budget is spent", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      rows = backlog(3);
      duringSend = async () => {
        vi.setSystemTime(Date.now() + 61_000);
      };

      await sweepLocation("loc-1");
      await settle();

      expect(sends).toEqual(["job-00", "job-01"]);
      expect(row("job-02").status).toBe("queued");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends a released job itself, in order, once the rival is done", async () => {
    rows = backlog(2);
    rivalClaims(rival(900_000, 50), 20);

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual(["job-00", "job-01"]);
  });

  it("sends a label reprinted while the drain is still running", async () => {
    rows = backlog(3);
    sendMock.mockImplementationOnce((job: { id: string }) => {
      sends.push(job.id);
      row(job.id).status = "failed";
      return Promise.resolve(false);
    });
    duringSend = async (id) => {
      if (id !== "job-01") return;
      Object.assign(row("job-00"), {
        status: "queued",
        requeued_at: ago(0),
        sent_at: null,
      });
      await dispatchJobs(["job-00"]);
    };

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual(["job-00", "job-01", "job-02", "job-00"]);
    expect(overlapped).toBe(false);
  });

  it("stops on a claim error without trying later labels", async () => {
    rows = backlog(3);
    claimError = { message: "connection reset" };
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await sweepLocation("loc-1");
    await settle();

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(sends).toEqual([]);
  });

  it("gives up after five claims in a row are lost", async () => {
    rows = backlog(1);
    rpcMock.mockResolvedValue({ data: [], error: null });

    await sweepLocation("loc-1");
    await settle();

    expect(rpcMock).toHaveBeenCalledTimes(5);
  });

  it("sends an order that arrives during a drain after the ones ahead of it", async () => {
    rows = backlog(3);
    duringSend = async (id) => {
      if (id !== "job-00") return;
      rows.push(queued("new", 0));
      await dispatchJobs(["new"]);
    };

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual(["job-00", "job-01", "job-02", "new"]);
    expect(overlapped).toBe(false);
  });

  it("clears a backlog above ten, oldest first", async () => {
    rows = backlog(25).reverse();

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual(inOrder(backlog(25)));
  });

  it.each([
    [25_000, []],
    [45_000, ["waiting"]],
  ])("treats a send %i ms old as in flight or lost", async (age, expected) => {
    rows = [
      queued("waiting", 1_000),
      queued("crashed", 30_000, { status: "sent", sent_at: ago(age) }),
    ];

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual(expected);
  });

  it("follows the label number when a batch ties on both times", async () => {
    const created_at = ago(1_000);
    rows = [
      ["x", 10],
      ["y", 1],
      ["z", 2],
    ].map(([id, n]) =>
      queued(String(id), 0, { created_at, source_ref: `b:label:${n}` }),
    );

    await dispatchJobs(["x", "y", "z"]);
    await settle();

    expect(sends).toEqual(["y", "z", "x"]);
  });

  it("stops after three failures and leaves the rest queued", async () => {
    rows = backlog(8);
    sendMock.mockImplementation((job: { id: string }) => {
      sends.push(job.id);
      row(job.id).status = "failed";
      return Promise.resolve(false);
    });

    await sweepLocation("loc-1");
    await settle();

    expect(sends).toEqual(["job-00", "job-01", "job-02"]);
    expect(rows.filter((r) => r.status === "queued")).toHaveLength(5);
  });

  it("carries on past a single failure", async () => {
    rows = backlog(3);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    sendMock.mockRejectedValueOnce(new Error("boom"));

    await sweepLocation("loc-1");
    await settle();

    expect(sendMock).toHaveBeenCalledTimes(3);
  });
});

describe("sweepLocation sent vendor_cloud jobs", () => {
  const sent = (id: string, ageMs: number) =>
    queued(id, ageMs, {
      status: "sent",
      sent_at: ago(ageMs),
      driver_ref: `ref-${id}`,
    });
  const failedIds = () => updateStatusMock.mock.calls.map((c) => c[0]);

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

    expect(failedIds()).toHaveLength(11);
  });
});
