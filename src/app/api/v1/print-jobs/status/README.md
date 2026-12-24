# status

## Purpose

`POST /api/v1/print-jobs/status`: a calling kit asks for the print status of up
to 20 orders in one call, to repair tickets whose status callback was lost.

## Contents

- `route.ts` - bearer secret (`verifyKitAuth`), body `{ "vendor_id": uuid,
"source_refs": [string] }` (1-20 refs, each 1-128 characters after trimming,
  with no double quote or backslash; duplicates are answered once). Answers
  `200 {"orders": [{"source_ref", "status", "attempt_at", "failure_reason"}]}`,
  400, 401, 429 or 503. `status` is `queued`, `printed`, `failed` or `unknown`.
  `unknown` means the read succeeded and this kit and vendor have no such
  order; any read error is a 503 for the whole request. `attempt_at` matches
  the callback for the same attempt. `failure_reason` is null for label
  batches and for anything not failed. No plan gate, since it only reads.
  Limits: the shared per-IP bucket, then 600 per 60 seconds per kit in its own
  `kit-status:<slug>` bucket, so polling cannot starve order creation.
- `route.test.ts` - auth, limits, validation and the 503.

## Connectivity

Calls `readOrderStatuses` (`@/lib/kit-status`), which sweeps the vendor's
overdue jobs before reading.

## Parent

[print-jobs](../README.md)
