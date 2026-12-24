# next-job

## Purpose

The Raspberry Pi agent's poll: claim the next job for its printer, if any.

## Contents

- `route.ts` — `GET`, bearer device token. Records the printer as seen,
  runs the location's sweep and claims at most one job through `claim_job`,
  so two agents can never print the same label. Tested in
  `../route.test.ts`.

## Parent

[bridge-agent](../README.md)

The response is `{job_id, sent_at}`. Keep the complete timestamp, including
microseconds and timezone, and echo it in the result request. It identifies
this claim, even when a vendor requeues and claims the same job again.

## Rate limits

Per-IP before the agent token is resolved: 240 requests per 60 seconds (`agent-ip:<ip>`; the agent polls `next-job` 20 times a minute). Over the limit: 429 with `Retry-After: 60`. A limiter outage fails open.

A token lookup that fails answers 503, not 401: the agent reads repeated 401s as being unpaired. The agent polls only while its printer is connected, so a printer that is off is not recorded as seen.

`route.ts` exports `maxDuration = 300`: its sweep or dispatch can drain a 4G
booth's queue after the response (see `src/lib/README.md`).
