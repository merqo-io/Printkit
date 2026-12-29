# requeue

## Purpose

`POST /api/v1/print-jobs/requeue`, a calling kit's "reprint": puts only the
failed labels of one order back in the queue.

## Contents

- `route.ts` — bearer auth, rate limits and body validation, then
  `requeueOrder` (`@/lib/requeue`).
- `route.test.ts` — response codes, body validation and the per-order limit.

The request and response contract is in the parent README.

## Parent

[print-jobs](../README.md)
