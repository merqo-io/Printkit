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
- `activity.ts` — `parseActivityParams()` and `listActivity()` for the
  `admin_audit` list: action and Singapore-day filters, 25 a page.
- `bench.ts` — list, create, rename and delete the admin's bench booths
  (`print_locations` with `source_kit` `printkit-bench`). Every query filters by
  id, owner and `source_kit`. Each write logs first and stops if the log fails.
  Delete removes the booth's jobs before the booth, so a partial failure can
  be retried.
- `showcase.ts` — `listShowcaseVendors()` and `isShowcaseVendor()` over
  `printkit.showcase_vendors`, whose booths the virtual printer may also use. A
  missing table means no accounts; the check fails closed on any error.
- `audit.ts` — `writeAudit()`: one `admin_audit` row, returning whether it was
  saved.
- `fake-db.test-support.ts` — in-memory service client for tests that applies
  query filters to rows.
- `bench.test.ts` covers the bench writes and audit; `bench-exclusions.test.ts`
  checks that bench rows change no vendor, Overview or merqo read.
- `showcase.test.ts` covers the showcase reads and their failures.
- `access.ts` is tested through `src/app/admin/gate.test.ts`; `overview.test.ts`
  and `activity.test.ts` cover the reads.
