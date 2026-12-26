# callback

## Purpose

Where Feie reports a print result for a job PrintKit handed it.

## Contents

- `route.ts` — `POST`, form-encoded. Verifies Feie's SHA256withRSA
  signature over the sorted `name=value&...` string with
  `FEIE_CALLBACK_PUBLIC_KEY`, then marks the job `printed` or `failed`.
  Answers the literal `SUCCESS` Feie waits for, including for an order that
  is not PrintKit's, so Feie stops retrying it. An unsigned or badly signed
  request changes nothing.
- `route.test.ts` — valid, failed, forged, wrongly built and unsigned
  callbacks, a missing key, and an unknown order.

## Parent

[feie](../README.md)

Persistence errors return HTTP 500 so Feie retries. Unknown, requeued and
already-settled jobs are acknowledged without another write. The write checks
both the current sent state and the signed driver reference atomically, so a
callback cannot settle a different delivery attempt after the lookup.

Callback form bodies are capped at 16 KiB of streamed bytes before RSA verification or database lookup. Both multipart and URL-encoded forms retain their signature semantics; oversized input returns 413 regardless of Content-Length.

A callback that fails the signature check (or arrives with no public key
configured) is logged as a `webhook_rejected` ops event (`signature_invalid`
or `public_key_missing`) against the vendor of the job its `orderId` names.
A long receipt is sent as several orders and the job stores only the last
one's id, so an earlier part's callback is one of these: it is acknowledged and
changes nothing.
An `orderId` that matches no job is not logged, and neither is a bench job. The log never changes the 401.

The `orderId`, `status` and `sign` form fields are parsed with `feieCallbackFieldsSchema` before the signature check.

A correctly signed "printed" callback is also accepted for an attempt the sweep
already failed with `driver_error`, as long as `orderId` still matches its
`driver_ref` (a requeue clears it). Cancelled, expired and newer attempts are
never overridden.

Bad or missing signatures are throttled per IP (429 after 30 a minute). A
missing public key and correctly signed callbacks are never throttled.
