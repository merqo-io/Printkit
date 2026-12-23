# admin

## Purpose

Server logic behind the staff portal (`src/app/admin`). Reads use the service
client, so callers must pass the gate first.

## Contents

- `access.ts` — `requireAdminMember()` (signed in and in `printkit.admins`, else 404) and `requireAdmin()` (also `aal2`, else `/mfa`; a failed level read
  counts as not `aal2`). Never uses `getVendorSession`, whose legal gate is for
  vendors.
- `overview.ts` — `getOverview()`: failed, stuck, unrouted, received and printed
  job counts (test prints left out) and offline printers (virtual left out).
  `null` means the read failed.
- `activity.ts` — `parseActivityParams()` and `listActivity()` for the
  `admin_audit` list: action and Singapore-day filters, 25 a page.
- `access.ts` is tested through `src/app/admin/gate.test.ts`; `overview.test.ts`
  and `activity.test.ts` cover the reads.
