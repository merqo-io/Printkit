import type { Json } from "@/lib/types";

/**
 * print_jobs.payload is jsonb (untyped Json) — this is the one place that
 * narrows a field out of it defensively, shared by the history table and
 * the bridge's auto-print label so both treat a missing/non-string field
 * the same way.
 */
export function payloadField(
  payload: Json,
  key: string,
  fallback = "Not given",
): string {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload))
    return fallback;
  const value = payload[key];
  return typeof value === "string" ? value : fallback;
}

/** A positive whole number from the payload, else null. */
export function payloadPositiveInt(payload: Json, key: string): number | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload))
    return null;
  const value = payload[key];
  return typeof value === "number" && Number.isInteger(value) && value >= 1
    ? value
    : null;
}
