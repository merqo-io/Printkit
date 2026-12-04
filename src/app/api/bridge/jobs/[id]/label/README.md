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

A booth with no printer, and any render error, fail the job with `driver_error` (422 for a missing printer or receipt job, 500 otherwise); only a job that is unknown or not the caller's is a 404.

A receipt job is never drawn on label media: it fails with `driver_error` and the route returns 422.
