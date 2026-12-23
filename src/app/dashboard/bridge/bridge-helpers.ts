import { reportPrintResult } from "./actions";
import type { Booth } from "./bridge-provider";

const LAST_BOOTH_KEY = "printkit:bridge-last-booth";
const REPORT_RETRY_MS = [200, 600];

export function readLastBooth(): Booth | null {
  try {
    const raw = window.localStorage.getItem(LAST_BOOTH_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "locationId" in parsed &&
      typeof parsed.locationId === "string"
    ) {
      const label =
        "label" in parsed && typeof parsed.label === "string"
          ? parsed.label
          : null;
      return { locationId: parsed.locationId, label };
    }
  } catch {
    // Storage blocked or corrupt: behave as if nothing was remembered.
  }
  return null;
}

export function writeLastBooth(booth: Booth | null): void {
  try {
    if (booth) {
      window.localStorage.setItem(LAST_BOOTH_KEY, JSON.stringify(booth));
    } else {
      window.localStorage.removeItem(LAST_BOOTH_KEY);
    }
  } catch {
    // Remembering the booth is a convenience only.
  }
}

export type SessionCheck = "ok" | "signed-out" | "unknown";

// Asked before the claim, heartbeat and result actions: a signed-out server
// action can be redirected to /login, which would take the Bluetooth
// connection with it.
export async function checkSession(): Promise<SessionCheck> {
  try {
    const response = await fetch("/api/bridge/session", { cache: "no-store" });
    if (response.status === 401) return "signed-out";
    return response.status === 204 ? "ok" : "unknown";
  } catch {
    return "unknown";
  }
}

// Repeating is safe: the action only writes while the job is still `sent` for
// this attempt, and answers success if it already holds the result.
export async function saveResult(
  jobId: string,
  result: "printed" | "failed",
  sentAt: string,
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      // An unanswered check may hide a signed-out session, so it waits too.
      if ((await checkSession()) !== "ok")
        throw new Error("session not confirmed");
      const outcome = await reportPrintResult(jobId, result, sentAt);
      if (!outcome.success) throw new Error(outcome.error);
      return;
    } catch (err) {
      if (attempt >= REPORT_RETRY_MS.length) throw err;
      await new Promise((done) => setTimeout(done, REPORT_RETRY_MS[attempt]));
    }
  }
}
