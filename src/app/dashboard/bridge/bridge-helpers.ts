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

// Repeating is safe: the action only writes while the job is still `sent` for
// this attempt, and answers success if it already holds the result.
export async function saveResult(
  jobId: string,
  result: "printed" | "failed",
  sentAt: string,
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const outcome = await reportPrintResult(jobId, result, sentAt);
      if (!outcome.success) throw new Error(outcome.error);
      return;
    } catch (err) {
      if (attempt >= REPORT_RETRY_MS.length) throw err;
      await new Promise((done) => setTimeout(done, REPORT_RETRY_MS[attempt]));
    }
  }
}

// A plain route, because a signed-out server action fails in too many ways to
// tell apart from a dropped network.
export async function isSignedOut(): Promise<boolean> {
  try {
    const response = await fetch("/api/bridge/session", { cache: "no-store" });
    return response.status === 401;
  } catch {
    return false;
  }
}
