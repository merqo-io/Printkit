# migrations

## Purpose

SQL schema for the `printkit` schema in the shared merqo Supabase project —
tables, RLS policies, and grants, applied in order.

## Contents

- `0001_printkit_core.sql` — `print_jobs` (job/transaction history, `job_type` column designed to hold future job types beyond `'label'`), `kit_api_keys`, base RLS + grants.
- `0002_printkit_admin.sql` — `admins` (allow-list) + `is_admin(uid)` + `admin_audit`, immutable from creation (no update/delete grant ever issued to service_role).
- `0003_printkit_print_jobs_idempotency.sql` — unique `(source_kit, source_ref)` constraint on `print_jobs`, so a retried job-creation call can't create a duplicate physical label; also drops `print_jobs_source_idx` (0001), now redundant with the new unique index on the same columns.
- `0004_printkit_realtime.sql` — adds `print_jobs` to the `supabase_realtime` publication so the bridge device's `postgres_changes` subscription (Plan 4) receives job-delivery events. RLS still governs which rows a session receives.
- `0005_print_locations.sql` — `print_locations` (location/booth registry per calling kit), `location_id` FK on `print_jobs`, per-vendor RLS, plus `print_locations_vendor_idx` (vendor_id, created_at) and `print_jobs_location_idx` (location_id) for the same RLS-filtered-by-vendor / FK-lookup access patterns as `0001`'s indexes.
- `0006_kit_api_keys_callback.sql` — adds nullable `callback_url`/`callback_secret` to `kit_api_keys`, so a calling kit's print-status callback is configured per-row (`src/lib/kit-callback.ts`) instead of hardcoded to one kit's env vars. Plaintext, not hashed — PrintKit must present them itself.
- `0007_legal_check_state.sql` — `legal_check_state`, a TTL cache (`email` PK, `checked_at`, `is_current`) for "is this vendor's terms/privacy acceptance current with merqo?" — PrintKit owns no acceptance record itself, so `src/lib/legal-gate.ts` calls merqo's `GET /api/merqo/legal-status` and caches the result here for 5 minutes, mirroring merqo's own `vendor_sync_state` throttle. Service-role only (RLS on, zero policies), same shape as `kit_api_keys`.
- `0008_printers_core.sql` — the printer-connectors core (`docs/superpowers/specs/2026-09-20-printer-connectors-design.md`): `printers` (one configured physical printer per `print_locations` row, carrying its catalog id, connector and driver, label size, `device_ref` and the `last_seen_at` health signal), `device_credentials` and `bridge_pairing_codes` (device-presented secrets as SHA-256 hashes, service-role only, zero policies — same shape as `kit_api_keys`), four new `print_jobs` columns (`driver_ref`, `failure_reason`, `sent_at`, `requeued_at`), and `claim_job(p_location_id, p_job_id)` — a `security definer` function that is the only path from `queued` to `sent`, using `for update skip locked` so two devices can never claim the same job. Also adds `print_locations_id_vendor_key` so `printers` enforces "the location belongs to the same vendor" with a composite FK rather than app code.
- `0014_rate_limits.sql`: `rate_limits` + `check_rate_limit(key, limit, window_seconds)`, the fixed-window limiter copied from PayKit `0019` (bounded inputs, sampled cleanup keeping a day of windows). RLS on, no policies; `EXECUTE` for `service_role` only. Backs the pairing and CloudPRNT route limits.
- `0015_fk_indexes.sql`: indexes the foreign key columns the Supabase advisor flagged as unindexed (`admin_audit.admin_id`, `bridge_pairing_codes.printer_id`, `printers (location_id, vendor_id)`, `print_batches.vendor_id`). All `create index if not exists`.

## Order, erasure and callback lookup

`0021_label_order.sql` gives child n of a batch `created_at` = batch time + n
microseconds and makes `claim_job` break ties on `created_at`, so `job_ids` and
a claim without a job id (the bridge agent's next-job pull) follow label order,
including after a whole batch is requeued. It does not order CloudPRNT's pick of
a requeued batch or Feie's simultaneous dispatch, which the app decides.
Batches queued before it keep their shared timestamp.

`0022_admin_audit_keeps_erased_users.sql` drops the `admin_audit.admin_id` foreign key to
`auth.users`, so an account with audit rows can be deleted while the trail stays
unchanged. It briefly locks `admin_audit` and `auth.users`, and gives up after
5 seconds rather than wait; re-run it then.

`0023_driver_ref_index.sql` indexes `print_jobs.driver_ref` (non-null) for the
Feie callback. Writes to `print_jobs` wait while it builds.

Each of the three is independent of the app deploy and safe to re-run.

## Parent

See the repo root [README.md](../../README.md) for the full layout.

Migration 0009 adds the service-only CloudPRNT revision claim wrapper. It
locks the exact advertised queued row before calling the existing claim RPC;
apply it before deploying the strict revision-token HTTP route.

## Label batches

`0011_label_batches.sql` adds atomic per-unit batches, service-only creation/status RPCs and vendor-read RLS. Apply through the normal human-controlled migration workflow before deploying the multi-label caller. The local-only regression command is documented in `scripts/test-label-batches.mjs`; it does not operate on Supabase.

## Ops events

`0013_ops_events.sql` adds `ops_events`, the append-only failure log behind
`GET /api/merqo/vendor-activity`'s incidents. Its `kind` check allows only the
kinds PrintKit writes (`print_failed`, `webhook_rejected`); `print_stuck` is
computed from `print_jobs`. `ref` and `code` are capped at 64 characters and
hold internal ids and machine codes only. RLS is on with zero policies, and
only `service_role` may select or insert. `purge_ops_events()` deletes rows
older than 30 days and runs daily as the `printkit-ops-events-purge` `pg_cron`
job; scheduling is best-effort, so the migration still applies where
`pg_cron` is unavailable.

`0017_vendor_entitlements.sql` adds `vendor_entitlements`, the cache of merqo's per-vendor entitlement push (own-row select, no client writes). `apply_vendor_entitlement` upserts by email and applies a push only when its `issued_at` is newer; `vendor_has_label_access` is the single definition of label access (live paid tier or running event pass). Both are `service_role`-only. PrintKit had no legacy plan columns, so there is no data migration: until merqo pushes, a vendor has no row and no label access.

## Scoped administration predicates

Migration 0010 limits `is_admin(uuid)` to the signed-in user or trusted service-role administration. Anonymous and foreign-user membership probing is denied; existing self-scoped RLS policies retain their behavior.

`0016_sticker_templates.sql` prepares versioned, vendor-readable booth templates and a service-only atomic save function. It must be reviewed and applied by the owner before dependent code is enabled. It also creates the private `sticker-logos` storage bucket (PNG/JPEG only, 512 KB limit) with a single `storage.objects` select policy confining each vendor to the `<vendor_id>/` folder. There are no write policies: uploads and deletes go through the service-role Server Actions.

`0018_retention_purges.sql` enforces the privacy notice's 90-day label-job retention. `purge_retention()` (`service_role`-only) clears `print_jobs.payload` to `{}` 90 days after `printed_at` (after `created_at` for a job never printed), clears a `print_batches` row's payload and labels once all its jobs are cleared (the labels array keeps its length), and deletes `bridge_pairing_codes` a day after `expires_at`. Rows stay so history counts and metrics keep working. It runs daily as the `printkit-retention-purge` `pg_cron` job; scheduling is best-effort like 0013. A `create_label_batch` retry against a cleared batch is rejected as a payload mismatch.

`0019_receipt_job_type.sql` widens the `print_jobs.job_type` check to accept `receipt`. A receipt order is stored as two jobs, `<source_ref>:customer` and `<source_ref>:kitchen`, with the copy name in the payload `variant`. Label and label-batch rows are unchanged.

`0020_location_aliases.sql` adds `print_jobs.location_ref` (the booth id the calling kit sent, kept so an unrouted job can be matched later) and `location_aliases`, a vendor-readable, service-write table mapping `(vendor_id, source_kit, external_ref)` to a printkit location. `create_label_batch` gains an optional `p_location_ref` that it stores on each child job.

`0024_showcase_vendors.sql` adds `showcase_vendors`, the accounts whose booths staff may attach the virtual printer to. RLS with no policies; `service_role` can only select, so rows are added by hand in the SQL editor. Deleting the auth user removes the row.
