# bridge

## Purpose

What a Bluetooth bridge device downloads to print. The bridge renders
nothing itself, so a Bluetooth printer produces the same label as a cloud
printer: PrintKit draws it, the device only pushes bytes over Bluetooth.

These routes are authenticated by the vendor's own session, because the
Android bridge is the vendor's browser. The Raspberry Pi agent has its own
token-authenticated endpoints under `../v1/bridge-agent/`.

## Contents

- `jobs/[id]/label/route.ts` — `GET /api/bridge/jobs/[id]/label`. Reads the
  job through the vendor's session client, so `print_jobs`' RLS policy
  decides whose job it is rather than a filter written here. Renders at the
  booth printer's own label size and dpi. A job the caller may not see and a
  job with no booth answer 404 alike, so the route never reveals which of
  those it was. A failed job read is a 503; a job that is not `sent`, a booth
  with no printer and an undrawable label are 422.
- `session/route.ts` — `GET /api/bridge/session`. 204 while signed in, 401
  when signed out, 503 when the auth server cannot answer, so an open bridge
  tab can tell a lost session from a dropped network. `?gate=1` adds the terms
  check (403) for the dashboard refresh; see [session](session/README.md).
- `sample-label/route.ts` — `GET /api/bridge/sample-label?location=<id>`.
  The test print during setup: a sample label drawn from the booth's active
  saved design, or the default layout when there is none, at that booth's own
  size, so what a vendor checks is what an order will produce.

## Parent

[api](../README.md)

The job id in `jobs/[id]/label` is parsed as a UUID before the read.
