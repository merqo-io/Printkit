# admin

## Purpose

Server logic behind the staff portal (`src/app/admin`). Reads use the service
client, so callers must pass the gate first.

## Contents

- `access.ts` — `requireAdminMember()` (signed in and in `printkit.admins`, else 404) and `requireAdmin()` (also `aal2`, else `/mfa`; a failed level read
  counts as not `aal2`). `adminMetadata()` gates a page title, so a 404 does
  not carry it. Never uses `getVendorSession`, whose legal gate is for
  vendors.
  Enrol the authenticator right after adding an admin to `printkit.admins`:
  whoever signs in first at `aal1` enrols the factor.
- `overview.ts` — `getOverview()`: failed, stuck, unrouted, received and printed
  job counts (test prints left out) and offline printers (only those that report status: Feie and virtual left out).
  `null` means the read failed.
- `activity.ts` — `parseActivityParams()` and `listActivity()` for the
  `admin_audit` list: action and Singapore-day filters, 25 a page.
- `access.ts` is tested through `src/app/admin/gate.test.ts`; `overview.test.ts`
  and `activity.test.ts` cover the reads.
