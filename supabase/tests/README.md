# tests

## Purpose

The pgTAP suite that proves PrintKit's Postgres-enforced authorization
actually holds. Because authorization lives in RLS policies and grants
rather than in application code, this suite — not the Vitest suite — is
the authoritative check on it: a mocked unit test can only assert what the
app _asks_ the database for, never what the database _permits_.

## Contents

- `rls.test.sql` — one rolled-back transaction with inline fixed-UUID
  fixtures (Vendor A, Vendor B). Asserts:
  - `print_jobs` and `admin_audit` tables exist.
  - **Cross-vendor isolation** — Vendor A reads only their own
    `print_jobs` row; Vendor B's select of the same table returns 0 rows.
  - **Writes are service-role only** — an authenticated vendor's insert
    into `print_jobs` throws (no insert policy is ever granted to
    `authenticated`; writes come from the bearer-secret `/api/v1/print-jobs`
    route or the dashboard's service-role reprint action).
  - **`admin_audit` is admin-read-only** — a non-admin authenticated user
    sees 0 rows, and (positive case) an admin sees their own inserted row —
    proving `is_admin()` actually returns true for an admin, not just false
    for everyone.
  - **`kit_api_keys` is service-role only** — an authenticated user's select
    throws `insufficient_privilege` (42501); the table has zero policies and
    zero grants to `authenticated`/`anon`.
  - **`print_locations` cross-vendor isolation** — Vendor A and Vendor B
    each register a location; each vendor's select returns only their own
    row, proving `print_locations_vendor_select` isn't a `using (true)`
    policy in disguise.
  - **`legal_check_state` is service-role-only** (migration `0007`) — RLS
    enabled, zero policies; both `authenticated` (vendor A) and `anon`
    are denied direct `SELECT`, matching `kit_api_keys`'s treatment.
  - **Printer-connectors core** (migration `0008`) — `printers` carries a
    vendor select policy; `device_credentials` and `bridge_pairing_codes`
    hold no grant to `anon`/`authenticated`; and `claim_job` is executable
    by `service_role` only, so no browser session can move a job from
    `queued` to `sent` itself.

  The `throws_ok` assertions pin errcode `42501` (`insufficient_privilege`)
  rather than accepting any error, so the suite can't pass on an unrelated
  failure. Keep `select plan(N)` in step with the number of assertions;
  pgTAP fails the run on a count mismatch.

- `rate-limits.test.sql`: `0014`: no client access to `rate_limits`, anon and authenticated cannot call the limiter, per-key counting, input bounds and window expiry.

- `db-hygiene.test.sql`: `0015`: the foreign key indexes exist and every PrintKit table has RLS on.

- `label-batches.test.sql`: label order through `job_ids` and `claim_job`,
  including a full requeue; `label_batch_status` roll-up, retry, legacy and
  atomicity cases; the `driver_ref` index.

- `account-erasure.test.sql`: deleting an `auth.users` row removes the vendor's
  rows and keeps the `admin_audit` row, which nobody can update or delete.

## Connectivity

Run with `supabase test db` (Supabase CLI, Docker required), which applies
`../migrations/` to a fresh local database first — so a malformed migration
fails here too. The fixtures are inline and self-contained — no seed file,
no API keys, no running Next.js app needed.

## Parent

See the repo root [README.md](../../README.md) for the full layout.

`ops-events.test.sql` proves `ops_events` is service-role only (RLS on;
`anon` and `authenticated` can neither select nor insert), that the `kind`
check rejects an unknown kind and `ref` rejects 65 characters, and that
`purge_ops_events()` deletes a 31-day-old row, keeps a 29-day-old row and is
not executable by `authenticated`.

`vendor-entitlements.test.sql` covers the entitlement cache: RLS own-row read, no client write grant, service-role-only execute on `apply_vendor_entitlement` and `vendor_has_label_access`, stale-push no-op, and the access truth table (no row, live paid, lapsed paid, running and expired event pass).

`showcase-vendors.test.sql` covers the showcase list: no access for `anon` or `authenticated`, select only for `service_role`, and removal with the auth user.

`cloudprnt-revision.test.sql` covers conditional claim revisions and stale outcomes. `admin-membership-scope.test.sql` checks authenticated users cannot probe another user through the admin-membership helper. These prepared SQL regressions remain unrun while the local database engine is unavailable.

CloudPRNT mutation assertions attach their data-modifying CTE to the top-level SELECT, as PostgreSQL requires. Each assertion retains its exact attempt/location/revision predicates and verifies the number of matched rows.

`sticker-templates.test.sql` checks booth ownership, service-only writes, version retention and vendor isolation for the template migration. It also proves the `sticker-logos` bucket is private and that a vendor reads only their own folder and cannot insert, update (including renaming into another folder) or delete any object, even in their own folder, with anonymous users denied.

`retention-purges.test.sql` covers `purge_retention()`: printed jobs older than 90 days are cleared while 89-day and recent jobs keep their payload, never-printed jobs follow `created_at`, a batch is cleared only when all its jobs are (labels keep their count), expired pairing codes go while live ones stay, a second run is a no-op, and `anon`/`authenticated` cannot execute it. Unrun locally while the database engine is unavailable; the CI `db` job runs it.

`location-aliases.test.sql` proves `location_aliases` has RLS on, a vendor reads only their own aliases, and authenticated users cannot insert.
