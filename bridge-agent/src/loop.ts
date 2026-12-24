import { HttpError, UnauthorizedError, type PrintkitClient } from "./client.js";

export type LabelPrinter = {
  /** Resolves once the printer is reachable; cheap while it stays connected. */
  connect(): Promise<void>;
  print(png: Uint8Array): Promise<void>;
  reconnect(): Promise<void>;
};

export type LoopDeps = {
  client: PrintkitClient;
  printer: LabelPrinter;
  log: (message: string) => void;
  sleep: (ms: number) => Promise<void>;
  now?: () => number;
  /** Aborting it ends the loop after the job in hand; nothing new is claimed. */
  stop?: AbortSignal;
};

export class PrinterUnreachableError extends Error {
  constructor(cause: unknown) {
    super(`Printer not reachable: ${String(cause)}`);
    this.name = "PrinterUnreachableError";
  }
}

export const POLL_INTERVAL_MS = 3000;
const MAX_BACKOFF_MS = 60_000;
/**
 * A printer that is out of labels or open still connects, so without a pause
 * of its own it would claim and fail the whole queue.
 */
const PRINT_PAUSE_MS = 30_000;
const MAX_PRINT_PAUSE_MS = 5 * 60_000;

/**
 * PrintKit fails a job it has heard nothing about for 120 seconds. The label
 * download gives up well inside that. The report keeps retrying until just
 * past it, counted from the claim, after which there is nothing left to save.
 * The unit's TimeoutStopSec has to stay above what these add up to.
 */
const LABEL_RETRY_DELAYS_MS = [2000, 5000];
const REPORT_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15_000, 30_000];
const REPORT_WINDOW_MS = 125_000;

/**
 * A single 401 is not proof of revocation: a server that cannot read its
 * database can answer one, and stopping is something only a person can undo.
 */
export const UNAUTHORIZED_LIMIT = 5;
export const UNAUTHORIZED_WINDOW_MS = 120_000;

function isRetryable(err: unknown): boolean {
  if (!(err instanceof HttpError)) return true;
  return err.status === 408 || err.status === 429 || err.status >= 500;
}

async function withRetry<T>(
  operation: () => Promise<T>,
  delayAfter: (attempt: number) => number | undefined,
  deps: LoopDeps,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (err) {
      const wait = isRetryable(err) ? delayAfter(attempt) : undefined;
      if (wait === undefined) throw err;
      deps.log(`Retrying after: ${String(err)}`);
      await deps.sleep(wait);
    }
  }
}

/**
 * Tells PrintKit the outcome. A report that never lands is only logged: the
 * label's fate is already decided, and reporting anything else in its place
 * would invite a duplicate reprint.
 */
async function report(
  deps: LoopDeps,
  job: { jobId: string; sentAt: string; claimedAt: number },
  result: "printed" | "failed",
): Promise<void> {
  const now = deps.now ?? Date.now;
  try {
    await withRetry(
      () => deps.client.reportResult(job.jobId, result, job.sentAt),
      (attempt) =>
        now() - job.claimedAt < REPORT_WINDOW_MS
          ? (REPORT_RETRY_DELAYS_MS[attempt] ?? 30_000)
          : undefined,
      deps,
    );
  } catch (err) {
    const warning =
      result === "printed"
        ? " The label did print: check for it before reprinting."
        : "";
    deps.log(
      `Could not report job ${job.jobId} as ${result}: ${String(err)}${warning}`,
    );
    if (err instanceof UnauthorizedError) throw err;
  }
}

/** Waits for the work, or only until a stop is asked for. */
async function unlessStopped(
  work: Promise<void>,
  stop: AbortSignal | undefined,
): Promise<void> {
  if (!stop) return work;
  let release = (): void => undefined;
  const stopped = new Promise<void>((resolve) => {
    release = resolve;
    stop.addEventListener("abort", release);
    if (stop.aborted) resolve();
  });
  try {
    await Promise.race([work, stopped]);
  } finally {
    // The signal outlives every wait, so listeners must not pile up on it.
    stop.removeEventListener("abort", release);
  }
}

/**
 * One poll: claim at most one job, print it, and say what happened. A print
 * failure is reported rather than retried, because printkit owns the retry
 * decision (a vendor reprints from the dashboard) and a silent retry loop
 * would burn labels. A printer fault is told apart from a label that could not
 * be downloaded, because only the former says the next job would fail too.
 */
export async function runOnce(
  deps: LoopDeps,
): Promise<"idle" | "printed" | "failed" | "print-failed"> {
  // Claiming is what marks a job sent and the printer online, so neither may
  // happen while there is nothing to print on.
  try {
    await unlessStopped(deps.printer.connect(), deps.stop);
  } catch (err) {
    throw new PrinterUnreachableError(err);
  }

  if (deps.stop?.aborted) return "idle";

  const next = await deps.client.nextJob();
  if (!next) return "idle";
  const job = { ...next, claimedAt: (deps.now ?? Date.now)() };

  deps.log(`Printing job ${job.jobId}`);
  let png: Uint8Array;
  try {
    png = await withRetry(
      () => deps.client.fetchLabel(job.jobId),
      (attempt) => LABEL_RETRY_DELAYS_MS[attempt],
      deps,
    );
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    deps.log(`Label download failed: ${String(err)}`);
    await report(deps, job, "failed");
    return "failed";
  }

  try {
    await deps.printer.print(png);
  } catch (err) {
    deps.log(`Print failed: ${String(err)}`);
    await deps.printer.reconnect();
    await report(deps, job, "failed");
    return "print-failed";
  }

  await report(deps, job, "printed");
  return "printed";
}

type Refusals = { count: number; since: number };

/** Logs a failed poll and says whether it settles that the agent is unpaired. */
function noteFailure(
  deps: LoopDeps,
  err: unknown,
  refusals: Refusals,
): "unpaired" | "retry" {
  if (err instanceof PrinterUnreachableError) {
    // PrintKit was not asked, so this says nothing about the pairing.
    deps.log(err.message);
    return "retry";
  }
  if (!(err instanceof UnauthorizedError)) {
    refusals.count = 0;
    deps.log(`Could not reach printkit: ${String(err)}`);
    return "retry";
  }

  const now = (deps.now ?? Date.now)();
  if (refusals.count === 0) refusals.since = now;
  refusals.count++;
  if (
    refusals.count >= UNAUTHORIZED_LIMIT &&
    now - refusals.since >= UNAUTHORIZED_WINDOW_MS
  ) {
    deps.log(
      "Unpaired by PrintKit. Stopping. Pair again with: printkit-bridge pair <code>, then restart the service.",
    );
    return "unpaired";
  }
  deps.log("PrintKit refused this agent's token. Trying again.");
  return "retry";
}

/**
 * The service loop. It backs off while printkit or the printer is
 * unreachable, holds off claiming for a growing while after a failed print
 * until a label prints again, and stops entirely once the agent has been unpaired, so a
 * revoked printer's agent does not keep knocking forever.
 */
export async function runLoop(
  deps: LoopDeps,
  shouldContinue: () => boolean = () => true,
): Promise<"unpaired" | "stopped"> {
  let backoff = POLL_INTERVAL_MS;
  let printPause = PRINT_PAUSE_MS;
  const refusals: Refusals = { count: 0, since: 0 };

  while (!deps.stop?.aborted && shouldContinue()) {
    let hold = 0;
    try {
      const outcome = await runOnce(deps);
      backoff = POLL_INTERVAL_MS;
      refusals.count = 0;
      if (outcome === "printed") printPause = PRINT_PAUSE_MS;
      if (outcome === "print-failed") {
        hold = printPause;
        printPause = Math.min(printPause * 2, MAX_PRINT_PAUSE_MS);
        deps.log(
          `The print failed. Check the labels and the printer lid. Trying again in ${hold / 1000} seconds.`,
        );
      }
    } catch (err) {
      if (noteFailure(deps, err, refusals) === "unpaired") return "unpaired";
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
    }

    await unlessStopped(deps.sleep(Math.max(backoff, hold)), deps.stop);
  }
  return "stopped";
}
