import { after } from "next/server";

/**
 * Runs work the response must not wait for. A serverless host may freeze the
 * function once the response is sent, so a bare unawaited promise can be lost;
 * `after` keeps the function alive until the task settles. `after` throws
 * outside a request scope (scripts, unit tests), where nothing would freeze
 * the process, so the task then starts straight away. Never throws.
 */
export function runAfterResponse(
  label: string,
  task: () => Promise<unknown>,
): void {
  const run = async () => {
    try {
      await task();
    } catch (err) {
      console.error(`${label} failed`, err);
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}
