# label

## Purpose

The label PNG for one job, for the Android bridge running in the vendor's
browser.

## Contents

- `route.ts` — `GET`. Session-authenticated; RLS decides whose job it is.
  See `../../../README.md`.
- `route.test.ts` — signed out, another vendor's job, no booth or printer,
  and the rendered PNG.

## Parent

[bridge](../../../README.md)

A job id that is not a UUID is a 404 without a database read.

A booth with no printer, and any render error, fail the job with `driver_error` and answer 422; the bridge retries 5xx but never 4xx, so a job recorded as failed is not printed on a second attempt. Only a job that is unknown or not the caller's is a 404; a job read that fails is a 503, so it is retried. A job that is not `sent` is answered 422 without being drawn or written, so a retry after a lost answer cannot print a settled job.

A receipt job is never drawn on label media: it fails with `driver_error` and the route returns 422.
