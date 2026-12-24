import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  runOnce,
  runLoop,
  PrinterUnreachableError,
  UNAUTHORIZED_LIMIT,
  UNAUTHORIZED_WINDOW_MS,
  type LoopDeps,
} from "./loop";
import { HttpError, UnauthorizedError } from "./client";

const ATTEMPT = "2026-10-08T00:00:00.123456+00:00";
const nextJob = vi.fn();
const fetchLabel = vi.fn();
const reportResult = vi.fn();
const print = vi.fn();
const reconnect = vi.fn();
const connect = vi.fn();
const log = vi.fn();
let clock = 0;
const sleep = vi.fn(async (ms: number) => {
  clock += ms;
});

function deps(): LoopDeps {
  return {
    client: {
      nextJob,
      fetchLabel,
      reportResult,
    } as unknown as LoopDeps["client"],
    printer: { connect, print, reconnect },
    log,
    sleep,
    now: () => clock,
  };
}

beforeEach(() => {
  nextJob.mockReset().mockResolvedValue(null);
  fetchLabel.mockReset().mockResolvedValue(new Uint8Array([1, 2, 3]));
  reportResult.mockReset().mockResolvedValue(undefined);
  print.mockReset().mockResolvedValue(undefined);
  reconnect.mockReset().mockResolvedValue(undefined);
  connect.mockReset().mockResolvedValue(undefined);
  clock = 0;
  log.mockReset();
  sleep.mockClear();
});

describe("runOnce", () => {
  it("does nothing when no job is waiting", async () => {
    expect(await runOnce(deps())).toBe("idle");
    expect(print).not.toHaveBeenCalled();
  });

  it("prints the claimed job and reports success", async () => {
    nextJob.mockResolvedValue({ jobId: "job-1", sentAt: ATTEMPT });

    expect(await runOnce(deps())).toBe("printed");

    expect(fetchLabel).toHaveBeenCalledWith("job-1");
    expect(print).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]));
    expect(reportResult).toHaveBeenCalledWith("job-1", "printed", ATTEMPT);
  });

  it("reports a failure instead of retrying silently", async () => {
    nextJob.mockResolvedValue({ jobId: "job-1", sentAt: ATTEMPT });
    print.mockRejectedValue(new Error("paper out"));

    expect(await runOnce(deps())).toBe("print-failed");

    expect(reportResult).toHaveBeenCalledWith("job-1", "failed", ATTEMPT);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("reconnects the printer after a failed print", async () => {
    nextJob.mockResolvedValue({ jobId: "job-1", sentAt: ATTEMPT });
    print.mockRejectedValue(new Error("disconnected"));

    await runOnce(deps());

    expect(reconnect).toHaveBeenCalled();
  });

  it("reports a failure when the label cannot be downloaded", async () => {
    nextJob.mockResolvedValue({ jobId: "job-1", sentAt: ATTEMPT });
    fetchLabel.mockRejectedValue(new Error("offline"));

    await runOnce(deps());

    expect(reportResult).toHaveBeenCalledWith("job-1", "failed", ATTEMPT);
  });

  it("lets an unpaired error through rather than reporting a print failure", async () => {
    nextJob.mockResolvedValue({ jobId: "job-1", sentAt: ATTEMPT });
    fetchLabel.mockRejectedValue(new UnauthorizedError());

    await expect(runOnce(deps())).rejects.toBeInstanceOf(UnauthorizedError);
    expect(reportResult).not.toHaveBeenCalled();
  });
});

describe("runLoop", () => {
  function times(count: number): () => boolean {
    let left = count;
    return () => left-- > 0;
  }

  it("keeps polling while it should continue", async () => {
    await runLoop(deps(), times(3));
    expect(nextJob).toHaveBeenCalledTimes(3);
  });

  it("backs off when PrintKit cannot be reached", async () => {
    nextJob.mockRejectedValue(new Error("network down"));

    await runLoop(deps(), times(3));

    const waits = sleep.mock.calls.map((call) => call[0] as number);
    expect(waits[1]).toBeGreaterThan(waits[0]);
    expect(waits[2]).toBeGreaterThan(waits[1]);
  });

  it("returns to the normal interval once PrintKit answers again", async () => {
    nextJob
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValue(null);

    await runLoop(deps(), times(2));

    const waits = sleep.mock.calls.map((call) => call[0] as number);
    expect(waits[1]).toBeLessThan(waits[0]);
  });

  it("stops once PrintKit has refused the token repeatedly over time", async () => {
    nextJob.mockRejectedValue(new UnauthorizedError());

    expect(await runLoop(deps(), times(50))).toBe("unpaired");

    expect(nextJob.mock.calls.length).toBeGreaterThanOrEqual(
      UNAUTHORIZED_LIMIT,
    );
    expect(nextJob.mock.calls.length).toBeLessThan(10);
    expect(clock).toBeGreaterThanOrEqual(UNAUTHORIZED_WINDOW_MS);
  });

  it("keeps going through a short run of refusals", async () => {
    nextJob
      .mockRejectedValueOnce(new UnauthorizedError())
      .mockRejectedValueOnce(new UnauthorizedError())
      .mockResolvedValue(null);

    expect(await runLoop(deps(), times(4))).toBe("stopped");
    expect(nextJob).toHaveBeenCalledTimes(4);
  });

  it("starts the count again after PrintKit accepts the token", async () => {
    let calls = 0;
    nextJob.mockImplementation(async () => {
      if (++calls % UNAUTHORIZED_LIMIT === 0) return null;
      throw new UnauthorizedError();
    });

    expect(await runLoop(deps(), times(30))).toBe("stopped");
  });

  it("claims nothing while the printer is unreachable, and backs off", async () => {
    connect.mockRejectedValue(new Error("printer off"));

    await runLoop(deps(), times(3));

    expect(nextJob).not.toHaveBeenCalled();
    expect(connect).toHaveBeenCalledTimes(3);
    const waits = sleep.mock.calls.map((call) => call[0]);
    expect(waits[2]).toBeGreaterThan(waits[0]!);
  });
});

describe("a claimed job", () => {
  const job = { jobId: "job-1", sentAt: ATTEMPT };

  beforeEach(() => {
    nextJob.mockResolvedValue(job);
  });

  it("is not claimed before the printer answers", async () => {
    connect.mockRejectedValue(new Error("printer off"));

    await expect(runOnce(deps())).rejects.toBeInstanceOf(
      PrinterUnreachableError,
    );
    expect(nextJob).not.toHaveBeenCalled();
  });

  it("is followed by no other claim until the printer is back", async () => {
    print.mockRejectedValueOnce(new Error("disconnected"));
    connect
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(new Error("printer off"));

    await runLoop(
      deps(),
      (() => {
        let left = 4;
        return () => left-- > 0;
      })(),
    );

    expect(nextJob).toHaveBeenCalledTimes(1);
  });

  it("retries the success report without printing again", async () => {
    reportResult
      .mockRejectedValueOnce(new Error("network down"))
      .mockRejectedValueOnce(new HttpError("Report failed", 503))
      .mockRejectedValueOnce(new UnauthorizedError())
      .mockResolvedValue(undefined);

    expect(await runOnce(deps())).toBe("printed");

    expect(print).toHaveBeenCalledTimes(1);
    expect(reportResult).toHaveBeenCalledTimes(4);
    expect(reportResult.mock.calls.every((call) => call[1] === "printed")).toBe(
      true,
    );
  });

  it("gives up reporting in bounded time and never says failed", async () => {
    reportResult.mockRejectedValue(new Error("network down"));

    expect(await runOnce(deps())).toBe("printed");

    expect(clock).toBeGreaterThan(120_000);
    expect(clock).toBeLessThan(170_000);
    expect(reportResult.mock.calls.every((call) => call[1] === "printed")).toBe(
      true,
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("The label did print"),
    );
  });

  it("does not repeat a report PrintKit has refused for good", async () => {
    reportResult.mockRejectedValue(new HttpError("Report failed", 409));

    expect(await runOnce(deps())).toBe("printed");
    expect(reportResult).toHaveBeenCalledTimes(1);
  });

  it("passes on a refusal that outlasts the report retries", async () => {
    reportResult.mockRejectedValue(new UnauthorizedError());

    await expect(runOnce(deps())).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it.each([
    ["a timeout", new Error("The operation timed out")],
    ["429", new HttpError("Label download failed", 429)],
    ["503", new HttpError("Label download failed", 503)],
  ])("downloads the label again after %s", async (_name, error) => {
    fetchLabel.mockRejectedValueOnce(error);

    expect(await runOnce(deps())).toBe("printed");
    expect(fetchLabel).toHaveBeenCalledTimes(2);
  });

  it("gives up on the label well inside the confirmation window", async () => {
    fetchLabel.mockRejectedValue(new HttpError("Label download failed", 500));

    expect(await runOnce(deps())).toBe("failed");

    expect(fetchLabel).toHaveBeenCalledTimes(3);
    expect(clock).toBeLessThan(30_000);
    expect(print).not.toHaveBeenCalled();
  });

  it("does not retry a label PrintKit will never serve", async () => {
    fetchLabel.mockRejectedValue(new HttpError("Label download failed", 422));

    expect(await runOnce(deps())).toBe("failed");
    expect(fetchLabel).toHaveBeenCalledTimes(1);
  });
});

it("prints three batch children independently and reconnects after the middle label fails", async () => {
  for (const id of ["one", "two", "three"])
    nextJob.mockResolvedValueOnce({ jobId: id, sentAt: ATTEMPT });
  print
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("paper out"))
    .mockResolvedValueOnce(undefined);
  expect(await runOnce(deps())).toBe("printed");
  expect(await runOnce(deps())).toBe("print-failed");
  expect(await runOnce(deps())).toBe("printed");
  expect(print).toHaveBeenCalledTimes(3);
  expect(reportResult.mock.calls).toEqual([
    ["one", "printed", ATTEMPT],
    ["two", "failed", ATTEMPT],
    ["three", "printed", ATTEMPT],
  ]);
  expect(reconnect).toHaveBeenCalledTimes(1);
});

describe("after a failed print", () => {
  const job = { jobId: "job-1", sentAt: ATTEMPT };
  const fault = new Error("paper out");

  beforeEach(() => {
    nextJob.mockResolvedValue(job);
    print.mockRejectedValue(fault);
  });

  function times(count: number): () => boolean {
    let left = count;
    return () => left-- > 0;
  }

  const waits = () => sleep.mock.calls.map((call) => call[0]);

  it("waits twice as long each time, up to five minutes", async () => {
    await runLoop(deps(), times(6));

    expect(waits()).toEqual([
      30_000, 60_000, 120_000, 240_000, 300_000, 300_000,
    ]);
    expect(log).toHaveBeenCalledWith(
      "The print failed. Check the labels and the printer lid. Trying again in 30 seconds.",
    );
  });

  it("starts over only after a label prints", async () => {
    print
      .mockRejectedValueOnce(fault)
      .mockRejectedValueOnce(fault)
      .mockResolvedValueOnce(undefined);

    await runLoop(deps(), times(4));

    expect(waits()).toEqual([30_000, 60_000, 3000, 30_000]);
  });

  it("keeps the wait growing across an idle poll", async () => {
    nextJob.mockResolvedValueOnce(job).mockResolvedValueOnce(null);

    await runLoop(deps(), times(3));

    expect(waits()).toEqual([30_000, 3000, 60_000]);
  });

  it("keeps the wait growing while the printer or PrintKit is unreachable", async () => {
    connect
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("printer off"));
    nextJob
      .mockResolvedValueOnce(job)
      .mockRejectedValueOnce(new Error("network down"));

    await runLoop(deps(), times(4));

    expect(waits()).toEqual([30_000, 6000, 12_000, 60_000]);
  });

  it("does not pause for a label that cannot be downloaded", async () => {
    fetchLabel.mockRejectedValue(new HttpError("Label download failed", 422));

    await runLoop(deps(), times(2));

    expect(waits()).toEqual([3000, 3000]);
  });

  it("keeps the wait growing across a failed download", async () => {
    fetchLabel
      .mockResolvedValueOnce(new Uint8Array([1]))
      .mockRejectedValueOnce(new HttpError("Label download failed", 422));

    await runLoop(deps(), times(3));

    expect(waits()).toEqual([30_000, 3000, 60_000]);
  });

  it("claims nothing until the wait is over, and stops without sitting it out", async () => {
    const stop = new AbortController();
    const held = vi.fn(() => new Promise<void>(() => undefined));
    const running = runLoop({ ...deps(), sleep: held, stop: stop.signal });
    await vi.waitFor(() => expect(held).toHaveBeenCalledWith(30_000));
    expect(nextJob).toHaveBeenCalledTimes(1);

    stop.abort();

    expect(await running).toBe("stopped");
    expect(nextJob).toHaveBeenCalledTimes(1);
  });
});

describe("stopping", () => {
  const job = { jobId: "job-1", sentAt: ATTEMPT };

  it("finishes and reports the job in hand, then claims no other", async () => {
    const stop = new AbortController();
    nextJob.mockResolvedValue(job);
    print.mockImplementation(async () => stop.abort());
    reportResult.mockRejectedValueOnce(new Error("network down"));

    expect(await runLoop({ ...deps(), stop: stop.signal })).toBe("stopped");

    expect(reportResult).toHaveBeenLastCalledWith("job-1", "printed", ATTEMPT);
    expect(reportResult).toHaveBeenCalledTimes(2);
    expect(nextJob).toHaveBeenCalledTimes(1);
  });

  it("does not wait out an idle sleep", async () => {
    const stop = new AbortController();
    const never = () => new Promise<void>(() => undefined);
    const running = runLoop({ ...deps(), sleep: never, stop: stop.signal });
    await vi.waitFor(() => expect(nextJob).toHaveBeenCalled());

    stop.abort();

    expect(await running).toBe("stopped");
    expect(nextJob).toHaveBeenCalledTimes(1);
  });

  it("claims nothing when stopped while looking for the printer", async () => {
    const stop = new AbortController();
    connect.mockImplementation(() => new Promise<void>(() => undefined));
    const running = runLoop({ ...deps(), stop: stop.signal });
    await vi.waitFor(() => expect(connect).toHaveBeenCalled());

    stop.abort();

    expect(await running).toBe("stopped");
    expect(nextJob).not.toHaveBeenCalled();
  });
});
