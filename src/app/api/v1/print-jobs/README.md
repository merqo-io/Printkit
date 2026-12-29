# print-jobs

## Purpose

Inbound `POST` route calling kits (QKit) use to queue a print job on
order-placed.

## Contents

- `route.ts` — `POST /api/v1/print-jobs`. Verifies the caller's bearer
  secret via `verifyKitAuth` (`@/lib/kit-auth`), validates the body with
  Zod (`vendor_id` UUID, `payload` object, `source_ref`, an optional
  `location_ref` — the calling kit's own opaque location id, e.g. QKit's
  `booths.id`, used to route the job to a specific paired bridge instead
  of just the vendor as a whole — and an optional `job_type`, limited
  to `label`, `label_batch` or `receipt`; anything else is a 400. The set mirrors the
  DB check plus the API-only batch mode, and a new job type widens both),
  then delegates to `createPrintJob`
  (`@/lib/print-jobs`). Returns 401 unauthenticated, 400 invalid body, 201
  with the new row's `id` on success, or the `createPrintJob` error's own
  status (e.g. 409 on a duplicate `source_kit`+`source_ref`, 403
  `{"error":"labels_not_entitled"}` when the vendor has neither a live
  paid entitlement nor a running event pass, 503 when that lookup fails).
  QKit surfaces any non-2xx `error` string the same way, so 403 was chosen
  over 402 to avoid proxy and CDN special-casing of "payment required". An omitted
  or unresolvable `location_ref` never fails the request — the job is
  still created, just without a `location_id`.
- `status/` - `POST /api/v1/print-jobs/status`, the batch status read (see
  [its README](status/README.md)).
- `route.test.ts` — auth rejection, body validation, success, and the
  pass-through error-status case.

- `requeue/route.ts` — `POST /api/v1/print-jobs/requeue`, a kit's "reprint":
  puts only the failed labels of one order back in the queue. Auth, IP and
  kit limits as the create route, plus 6 per minute per order
  (`requeue:<kit>:<source_ref>`). Logic lives in `@/lib/requeue`.

## Requeue failed labels

Body: `{ "vendor_id": uuid, "source_ref": string, "location_ref"?: string }`.
Response 200: `{ "id", "status": "queued" | "printed", "requeued": n,
"attempt_at": "YYYY-MM-DDTHH:mm:ss.ffffffZ" }`. `attempt_at` is comparable
with the one in a later status callback.

| Code | When                                                                    |
| ---- | ----------------------------------------------------------------------- |
| 400  | invalid body                                                            |
| 401  | bad bearer                                                              |
| 403  | `code: labels_not_entitled`, plan lapsed; nothing is written            |
| 404  | `code: order_not_found`; another vendor's or kit's order looks the same |
| 410  | `code: payload_expired`, every failed label was purged after 90 days    |
| 429  | rate limit                                                              |
| 503  | entitlement or database lookup failed                                   |

Printed, sent and queued labels are never touched, so nothing failed means
`requeued: 0`, and a repeated call is safe. No "queued" callback is sent.

## Connectivity

Calls `createPrintJob` (`@/lib/print-jobs`), which resolves `location_ref`
via `resolveActiveLocation` (`@/lib/print-locations`) before inserting.

## Parent

[src/app](../../../README.md)

Request parsing rejects oversized bodies before privileged creation. Connector payload byte limits are enforced separately before dispatch.

## Label batches

Set `job_type` to `label_batch` and send `labels: [{ item_name, item_options? }, ...]` (1–100 units). Common `payload` still holds `customer_name` and `order_number`. The response `id` is a batch UUID. Identical retries return the same batch without duplicating children. Changed snapshots return 422; a pre-existing legacy job returns 409. Callback `source_ref` remains the original order reference and reports printed only after all children succeed. Migration 0011 is required; legacy bodies retain their original behavior. Request bodies are bounded at 64 KiB.

## Receipts

Set `job_type` to `receipt` and send `payload` as receipt payload v1:

```json
{
  "_printkit_receipt": "v1",
  "order_number": "A042",
  "vendor_name": "Ah Seng Chicken Rice",
  "customer_name": "Ada",
  "items": [
    {
      "name": "鸡饭 Chicken rice",
      "qty": 2,
      "options": "No cucumber",
      "price": 7
    }
  ],
  "notes": "Pack chilli separately",
  "total": 14,
  "paid": false,
  "created_at": "2026-12-04T10:00:00+08:00"
}
```

Required: `_printkit_receipt` (`"v1"`), `order_number` (1-40 chars) and 1-100 `items` (`name` 1-120, `qty` 1-999, optional `options` and `price`). Optional: `vendor_name`, `customer_name`, `notes`, `total`, `paid` (printed as Paid or Unpaid; printkit never touches funds) and an ISO `created_at`. One request creates two jobs, `<source_ref>:customer` and `<source_ref>:kitchen`; the kitchen copy has no prices. `source_ref` can be at most 119 characters so the suffix fits. The response is `201 {"id": <customer job id>, "jobs": {"customer", "kitchen"}}`. An identical retry returns the same ids with 200 and creates nothing; a retry with a changed order returns 422, and a bad payload returns 422, and a `source_ref` over 119 characters returns 400. Status callbacks for a receipt job carry the original order `source_ref` plus `variant` (`customer` or `kitchen`), one callback per copy; label callbacks are unchanged. A receipt that cannot print (a label-only printer, or an unparseable payload) is failed with `driver_error`, never drawn as a label. Requires migration 0019.

## Rate limits

Per-IP before authentication: 300 requests per 60 seconds (`kit-ip:<ip>`, from the Vercel/real-IP/last-forwarded hop; skipped when no IP is resolvable). Per kit after authentication: 600 per 60 seconds (`kit:<slug>`). Over either: 429 with `Retry-After: 60`. A limiter outage fails open so orders still print.

`payload.queue_position` is optional: an integer from 1 to 9999 (open orders ahead plus one). Anything else is a 400. It is printed as "Queue #n" at the top left of the default label, on the same row as the unit position. A saved sticker design can place it with the Queue position field; a design without that field gets it small in the first free spot in the bottom-right corner (customer name or other text is narrowed if needed, and it is skipped if a logo is in the way), never overlapping other elements. Label payloads over 4 KB are a 400; receipts are exempt. `print-chain.integration.test.ts` drives `src/test/fixtures/qkit-print-job.json` (the exact request qkit sends) through route, job creation, claim, label render, dry-run result and the kit callback against an in-memory Supabase fake (the claim and result actions see a signed-in session); copy the fixture byte-for-byte into qkit's tests.

The response never waits for a printer maker: jobs are sent after it, one at a
time in label order. Repeating a request for a single-label job that already
printed or failed still answers 409 and sends the status callback again.

`route.ts` exports `maxDuration = 300`: its sweep or dispatch can drain a 4G
booth's queue after the response (see `src/lib/README.md`).
