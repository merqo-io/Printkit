# merqo

## Purpose

merqo-facing route handlers: bearer-authenticated endpoints the merqo hub
calls into PrintKit.

## Contents

- `vendor-activity/` — `GET`, one vendor's printer and job activity and
  recent incidents by email, for merqo's `/admin/vendors/[email]` page.

- `print-jobs/` — `GET`, read-only cross-vendor print-job feed with 24h
  per-status counts, for merqo's admin triage page.

- `entitlement/` - `POST`, merqo's push of a vendor's entitlement, cached in
  `printkit.vendor_entitlements` and read by the label gate.

## Connectivity

Read routes check `bearerOk(request)` (`@/lib/merqo-auth`) against
`MERQO_METRICS_SECRET`; `entitlement/` checks `provisionBearerOk` against
`MERQO_PROVISION_SECRET`. Both run before any database access. merqo reads the matching
secret from its `products.metrics_secret` row for slug `printkit`.

## Parent

See the repo root [README.md](../../../../README.md) for the full layout.
