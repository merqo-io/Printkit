# print-jobs

## Purpose

`GET /api/merqo/print-jobs?status=&email=&limit=`: read-only feed of print
jobs across vendors for merqo hub's admin triage page. `status` is one of
`queued|sent|printed|failed`, `email` scopes to one vendor, `limit` is 1-200
(default 100). Responds `{ jobs, counts, generatedAt }`; jobs are newest first
and `counts` covers jobs created in the last 24 hours (scoped by `email`,
ignoring `status`). Job payloads are never returned.

## Contents

- `route.ts` — 401 without the `MERQO_METRICS_SECRET` bearer, 400 on bad
  params, 404 for an unknown email, 503 when the user listing or a read fails.
  Query and mapping live in `readPrintJobs` (`src/lib/merqo-print-jobs.ts`).
- `route.test.ts` — auth, validation, 404, 503, and parameter pass-through.

## Parent

[merqo](../README.md)
