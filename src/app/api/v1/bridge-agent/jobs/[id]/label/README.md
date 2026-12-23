# label

## Purpose

The label PNG for a job the agent has already claimed.

## Contents

- `route.ts` — `GET`, bearer device token. Refuses a job that is not this
  printer's or not in `sent`. Tested in `../../../route.test.ts`.

## Parent

[bridge-agent](../../../README.md)

The job id is parsed as a UUID before the read.

## Rate limits

Per-IP before the agent token is resolved: 240 requests per 60 seconds (`agent-ip:<ip>`; the agent polls `next-job` 20 times a minute). Over the limit: 429 with `Retry-After: 60`. A limiter outage fails open.

A receipt job is never drawn on label media: it fails with `driver_error` and the route returns 422.

A token lookup or job read that fails answers 503, so the agent retries the download.
