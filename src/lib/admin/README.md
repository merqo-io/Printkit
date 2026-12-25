# admin

## Purpose

Server logic behind the staff portal (`src/app/admin`). Reads and writes use
the service client, so callers must pass the gate first.

## Contents

- `access.ts` — `requireAdminMember()` (signed in and in `printkit.admins`, else 404) and `requireAdmin()` (also `aal2`, else `/mfa`; a failed level read
  counts as not `aal2`). `adminMetadata()` gates a page title, so a 404 does
  not carry it. Never uses `getVendorSession`, whose legal gate is for
  vendors.
  Enrol the authenticator right after adding an admin to `printkit.admins`:
  whoever signs in first at `aal1` enrols the factor.
- `overview.ts` — `getOverview()`: failed, stuck, unrouted, received and printed
  job counts (test prints and bench jobs left out) and offline printers (only those that report status: Feie, virtual and bench booths left out).
  `null` means the read failed.
- `manifest.ts` — what PrintKit adds to the staff portal: its sections, the four
  staff capabilities (all `strictAudit`) and the legacy action names the
  Activity filter still offers.
- `runner.ts` — `runAdminAction()`: the shared `createAdminAction` wired to
  `requireAdmin()`. A `started` row is written first and the action stops if
  that fails, then a `completed` or `failed` row follows.
- `activity.ts` — `listActivity()`: one page of `admin_audit` for the shared
  Activity page. Shows staff emails ("System" for device events), booth names,
  and only allowlisted detail keys. A vendor or device row's detail is read only
  for the keys the server sets on that action, so it cannot fake a target, an
  account, a reason or an outcome.
- `bench.ts` — list, find, insert, rename and remove the admin's bench booths
  (`print_locations` with `source_kit` `printkit-bench`). Every query filters by
  id, owner and `source_kit`. Remove takes the booth's jobs before the booth, so
  a partial failure can be retried.
- `showcase.ts` — `listShowcaseVendors()` and `isShowcaseVendor()` over
  `printkit.showcase_vendors`, whose booths the virtual printer may also use. A
  missing table means no accounts; the check fails closed on any error.
- `fake-db.test-support.ts` — in-memory service client for tests that applies
  query filters to rows.
- `bench.test.ts` covers the bench reads and writes; `bench-exclusions.test.ts`
  checks that bench rows change no vendor, Overview or merqo read.
- `showcase.test.ts` covers the showcase reads and their failures.
- `access.ts` is tested through `src/app/admin/gate.test.ts`; `overview.test.ts`
  and `activity.test.ts` cover the reads.
