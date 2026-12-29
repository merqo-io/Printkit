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
  job figures, the worst-hit vendors behind each problem, vendor totals by plan,
  the needs attention and stuck counts (the vendor list's rules, without its two
  weeks of jobs), the stuck vendors with why, offline printers, and the users and vendor ids that
  `latestActivity()` names and links. Each figure is null when its own read fails.
  `readTrackedPrinters()` is the offline rule, shared with Support.
- `support.ts` — `listSupportLabels()` and `listOfflinePrinters()` for the
  Support page, 25 a page. Any failed read throws except an email lookup, which
  shows the id. Of a job's payload only the order number is selected.
- `support-actions.ts` — the checks and writes behind the Support page's reprint
  and cancel. The vendor id comes from the job row. Reprint needs a `failed` job
  with its payload, label access (receipts too) and an active booth of that
  vendor; cancel needs a `queued` one.
- `support-views.ts` — the Support page's four views and their addresses.
- `job-words.ts` — staff wording for job statuses and failure reasons.
- `job-filters.ts` — what counts as a real, failed, stuck or unrouted job,
  shared by Overview and the vendor reads.
- `vendor-rule.ts` — who is a vendor: a booth of their own, a job that needs
  attention, or label access by the same rule as
  `printkit.vendor_has_label_access`. Sign-in is shared by every kit, so an
  account alone does not count.
- `vendor-status.ts` — one status per vendor, first match wins.
- `vendors.ts` — `listVendors()` and `loadVendor()` for the vendor pages. Any
  failed read throws, so no page shows part of the data. Job payloads are never
  selected.
- `read-all.ts` — keyset paging past PostgREST's row cap.
- `load-failed.ts` — a page's catch for a failed load.
- `manifest.ts` — what PrintKit adds to the staff portal: its sections, the seven
  staff capabilities (all `strictAudit`) and the legacy action names the
  Activity filter still offers.
- `runner.ts` — `runAdminAction()`: the shared `createAdminAction` wired to
  `requireAdmin()`. A `started` row is written first and the action stops if
  that fails, then a `completed` or `failed` row follows.
- `activity.ts` — `latestActivity()`: the newest rows for Overview, linking the
  vendor each is about. `listActivity()`: one page of `admin_audit` for the shared
  Activity page. Shows staff emails ("System" for device events), booth names,
  and only allowlisted detail keys. A vendor or device row's detail is read only
  for the keys the server sets on that action, so it cannot fake a target, an
  account, a reason or an outcome. One vendor's rows are their own vendor and
  device actions plus staff actions whose `detail.vendorId` names them; the
  Activity filter and the vendor page share that query. A "Reprint all failed"
  row (`manual_reprint_all`) covers many jobs, so it names none.
- `bench.ts` — list, find, insert, rename and remove the admin's bench booths
  (`print_locations` with `source_kit` `printkit-bench`). Every query filters by
  id, owner and `source_kit`. Remove takes the booth's jobs before the booth, so
  a partial failure can be retried.
- `showcase.ts` — `listShowcaseVendors()` and `isShowcaseVendor()` over
  `printkit.showcase_vendors`, whose booths the virtual printer may also use. A
  missing table means no accounts; the check fails closed on any error.
- `fake-db.test-support.ts` — in-memory service client for tests that applies
  query filters to rows; `vendor-fixtures.test-support.ts` adds made-up vendor
  rows.
- `bench.test.ts` covers the bench reads and writes; `bench-exclusions.test.ts`
  checks that bench rows change no vendor, Overview or merqo read (job lists,
  first-print check and hub metrics included).
- `showcase.test.ts` covers the showcase reads and their failures.
- `support.test.ts` covers the Support reads, paging, failures and that list
  totals match the Overview counts.
- `vendors.test.ts`, `vendor-status.test.ts` and `activity-vendor.test.ts`
  cover the vendor reads, statuses and filter.
- `access.ts` is tested through `src/app/admin/gate.test.ts`; `overview.test.ts`
  and `activity.test.ts` cover the reads.
