import { z } from "zod";
import { postKitCallback } from "@merqo/ui/kit-api";
import { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT, isTestPrint } from "@/lib/test-print";

// Outbound, per-kit callback on a print job's status change -- looks the
// target kit's callback_url/callback_secret up from kit_api_keys instead of
// one hardcoded kit's env vars. Never throws, and a kit with no callback
// configured is skipped silently, not an error.

// Waits before the second and third attempt.
const RETRY_DELAYS_MS = [500, 2_000];
// No attempt starts later than this, so a kit that only times out cannot hold
// the function for several full timeouts.
const RETRY_DEADLINE_MS = 10_000;

type Callback = Parameters<typeof postKitCallback>;

/**
 * Re-sending is safe because the receiver is idempotent per attempt_at. A
 * result without a status is a network failure or timeout; any other 4xx
 * would be refused again.
 */
async function postWithRetry(
  target: Callback[0],
  body: Callback[1],
): Promise<{ ok: boolean; detail: string }> {
  const startedAt = Date.now();
  for (let attempt = 0; ; attempt += 1) {
    let status: number | undefined;
    let detail: string;
    try {
      const result = await postKitCallback(target, body);
      if (result.ok) return { ok: true, detail: "" };
      status = result.status;
      detail = [result.reason, result.status].filter(Boolean).join(" ");
    } catch (err) {
      detail = err instanceof Error ? err.message : String(err);
    }
    const retryable = status === undefined || status === 429 || status >= 500;
    const delay = RETRY_DELAYS_MS[attempt];
    if (
      !retryable ||
      delay === undefined ||
      Date.now() - startedAt + delay > RETRY_DEADLINE_MS
    ) {
      return { ok: false, detail };
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

function orderParts(order: string | { ref: string; variant?: string }) {
  return typeof order === "string" ? { ref: order, variant: undefined } : order;
}

/**
 * The attempt_at a kit receives: UTC with six fractional digits. Null for
 * anything else.
 */
export function formatAttemptAt(value: string): string | null {
  // Supabase returns UTC offsets; preserve microseconds when canonicalizing.
  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(
      value,
    );
  if (!match) return null;
  const attempt = match[1] + "." + (match[2] ?? "").padEnd(6, "0") + "Z";
  return z.string().datetime({ precision: 6 }).safeParse(attempt).success
    ? attempt
    : null;
}

export async function notifyKitPrintStatus(
  kitSlug: string,
  order: string | { ref: string; variant: "customer" | "kitchen" },
  status: "printed" | "failed",
  attemptAt: string,
): Promise<void> {
  const { ref: sourceRef, variant } = orderParts(order);
  // Test and bench prints belong to no order, so there is nobody to tell.
  if (isTestPrint(kitSlug) || kitSlug === BENCH_SOURCE_KIT) return;
  try {
    const attempt = formatAttemptAt(attemptAt);
    if (!attempt) return;
    const supabase = await createServiceClient();
    const { data, error } = await supabase
      .from("kit_api_keys")
      .select("callback_url, callback_secret")
      .eq("kit_slug", kitSlug)
      .maybeSingle();

    if (error) {
      console.error(
        "notifyKitPrintStatus: kit_api_keys lookup failed",
        error.message,
      );
      return;
    }
    if (!data?.callback_url || !data?.callback_secret) {
      return;
    }

    // source_ref is the calling kit's own reference for the job, under the
    // name every printkit API uses for it. order_id carries the same value for
    // a receiver that still reads that name.
    const result = await postWithRetry(
      { url: data.callback_url, secret: data.callback_secret },
      {
        source_ref: sourceRef,
        order_id: sourceRef,
        status,
        attempt_at: attempt,
        ...(variant ? { variant } : {}),
      },
    );
    if (!result.ok) {
      console.error(
        `notifyKitPrintStatus: ${kitSlug} callback failed (${result.detail})`,
      );
    }
  } catch (err) {
    console.error(
      "notifyKitPrintStatus failed",
      err instanceof Error ? err.message : err,
    );
  }
}
