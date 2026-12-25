# vendor-metrics

## Purpose

`GET /api/merqo/vendor-metrics?email=...`: a vendor's own numbers for the
PrintKit tile on merqo's vendor dashboard.

## Contents

- `route.ts` — 401 without the `MERQO_METRICS_SECRET` bearer, 400 without a
  valid email, 404 when no auth user has that email, 503 when the user listing
  or a stats read fails. The reads are three head counts and a one-row probe,
  all filtered to the vendor, with bench booths' printers and jobs left out. The payload comes from `computeVendorMetrics`
  (`src/lib/merqo-vendor-metrics.ts`): labels printed (by `printed_at`) and
  failed print jobs (by `created_at`) over the last 7 Singapore days, then
  printers set up. A vendor with no printer and no job gets `metrics: []`,
  which hides the tile. No plan hides any of these figures.
- `route.test.ts` — auth, validation, 404, 503, a local copy of merqo's
  contract, window boundaries, vendor scoping and the empty cases.

## Parent

[merqo](../README.md)
