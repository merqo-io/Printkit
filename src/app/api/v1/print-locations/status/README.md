# status

## Purpose

`GET /api/v1/print-locations/status?source_ref=<ref>` — a calling kit asks
whether one of its own locations has a printer set up, and whether that
printer is currently reachable. QKit's booth Printing section renders this
directly.

It exists so a calling kit never needs PrintKit's Supabase realtime
channels (or its database) to show printer status: one bearer-authed HTTP
read, same as every other cross-kit call.

## Contents

- `route.ts` — `GET`. Verifies the caller with `verifyKitAuth` (401
  otherwise), requires `source_ref` (400 otherwise), and resolves it
  through `resolveActiveLocation` scoped to the calling kit's own slug, so
  one kit can never read another kit's location. Runs `sweepLocation` for
  that location as a side effect, which is what applies job expiry and
  unconfirmed-send timeouts without a scheduler.

Responses:

```json
{
  "registered": true,
  "printer": null,
  "manage_url": "https://printkit.merqo.io/dashboard/printers/new?location=<location id>"
}
```

for a location with no printer yet, or:

```json
{
  "registered": true,
  "printer": {
    "display_name": "Feie FP-N20H",
    "catalog_id": "feie-fp-n20h",
    "connector": "vendor_cloud",
    "state": "online",
    "last_seen_at": "2026-09-20T10:15:00Z",
    "hardware_verified": false
  },
  "manage_url": "https://printkit.merqo.io/dashboard/printers#booth-<location id>"
}
```

`registered` is in every 200 answer. `false` means no active location was
found for that `source_ref`: it is unknown, inactive, or the lookup failed.
Registering it again is safe, because `POST /api/v1/print-locations` is an
upsert on the calling kit and `source_ref`. `printer` is then `null`.

`manage_url` is in every 200 answer. It is the PrintKit page a vendor should
open for that location, so a calling kit shows one link and never builds a
PrintKit path of its own:

| The location                     | `manage_url` points to                   |
| -------------------------------- | ---------------------------------------- |
| unknown to PrintKit, or inactive | the printers list                        |
| active, no printer               | the picker for that location             |
| active, has a printer            | that location's row on the printers list |

It comes from `locationManageUrl` (`../../../../lib/manage-url.ts`). Its
origin is `publicSiteUrl()`, or the origin the request arrived on when no
public origin is configured.

`state` is `online` when the printer was seen inside the last 150 seconds,
otherwise `offline`. `hardware_verified` is false until merqo has tested
that model's driver on a real unit, so a kit can label it honestly.

## Connectivity

Reads `../../../../lib/printers.ts` (printer row and health),
`../../../../lib/job-dispatch.ts` (the sweep),
`../../../../lib/printer-catalog.ts` (the hardware-verified flag) and
`../../../../lib/manage-url.ts` (the link).

## Parent

[print-locations](../README.md)

## Rate limits

Per-IP before authentication: 300 requests per 60 seconds (`kit-ip:<ip>`, from the Vercel/real-IP/last-forwarded hop; skipped when no IP is resolvable). Per kit after authentication: 600 per 60 seconds (`kit:<slug>`). Over either: 429 with `Retry-After: 60`. A limiter outage fails open so orders still print.

The `state` field uses the same per-catalog online window as the dashboard: 150 seconds for real connectors, 5 minutes for the `virtual` catalog entry.

`route.ts` exports `maxDuration = 300`: its sweep or dispatch can drain a 4G
booth's queue after the response (see `src/lib/README.md`).
