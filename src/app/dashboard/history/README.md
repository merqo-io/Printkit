# history

## Purpose

Vendor-facing print job history — full list, newest first.

## Contents

- `page.tsx` leaves admin bench jobs out of the list and the queued count.
- `page.tsx` loads 50 jobs and an older-page cursor using `listPrintHistoryPage`. The validated created_at/id cursor preserves stable ordering; unrouted and failed filtering happen in the database before the limit. `?status=failed` turns on the failed filter (`failedLabels`, all ages); other `status` values are ignored and `?unrouted=1` wins over it. Queries continue across lower server caps and errors propagate to the dashboard error boundary. A malformed, stale or edited `?cursor=` fails `isHistoryCursor` and shows the newest page, keeping the active filter.
- `page.tsx` renders `../auto-refresh.tsx` on the newest page only: every 15 s while a listed job is `queued` or `sent`, otherwise every 60 s. Older pages (`?cursor=`) do not refresh, so rows stay put.
- "Reprint all failed" (`reprint-all-button.tsx`, `reprintAllFailed` in `actions.ts`) shows on the newest page of the failed filter when `selectReprintable` finds an eligible label. The action takes no ids, recomputes the selection, checks entitlement once, requeues with `requeueFailedJobs`, dispatches what was written and records one `manual_reprint_all` audit row. The dialog warns about possible duplicates, booths with no online printer, the 100-label limit and labels that need a booth.
- `history-search.tsx` (client) is a GET form that puts `?q=` in the URL and keeps the filter. A search drops the cursor, is kept on the pager and filter links, and hides "Reprint all failed" and "Cancel all queued", which act on every failed or queued label and not only on the results. A leading "#" is dropped from the search. Emptying the box leaves the search.
- `history-filter.tsx` — client component wrapping the shared `SegmentedControl` in link mode ("All labels" / "Failed" / "Needs a booth"; the last two are the `?status=failed` and `?unrouted=1` deep links). It must stay client-side: `page.tsx` is a Server Component, and passing `next/link` as `LinkComponent` from there throws a function-prop error (React #441 in production). `page-boundary.dom.test.tsx` guards this.
- `page.tsx` renders `HistoryFilter` and passes an empty message that fits the view (no unrouted jobs, no failed labels, no older jobs). Paging links are outline buttons and keep the active filter.
- `job-history-table.tsx` — domain column adapter over shared `DataTable` for jobs (customer name, order #, booth, status badge, created time via the shared `Timestamp` (datetime variant, Singapore time), action). The booth column shows the embedded `print_locations.label` for a routed job, or "Needs a booth" plus an `AssignLocationControl` when `location_id` is null. A failed row shows a plain-language line under its badge from `failure-reason-copy.ts` (maps `failure_reason` codes, with a fallback for null or unknown codes; the raw code is never shown). The action column renders `ReprintButton` (a "Print this label again?" confirm step, disabled while pending, success toast names the booth) for `failed` or already-`printed` rows (a vendor who lost/peeled a good label can reprint it too, not just a genuine failure) — `queued`/`sent` stay excluded, since reprinting either would race an in-flight print. A dashboard test label (`source_kit` `printkit-test`) reads "Test print" with no order number. Empty state when there are no jobs yet.
  Takes an optional `emptyMessage` (the muted sentence under the "No labels yet." headline of the shared `EmptyState`). Below `md` (768px) it renders `JobHistoryCards` instead of the table (both are in the DOM, CSS shows one), so Overview gets the phone layout too. Reprint is hidden for test prints.
- `job-history-cards.tsx` — phone card list for the same rows: flat 12px-radius cards, status word + colour, mono order number and time.
- `assign-location-control.tsx` — client component for manually routing an unrouted job: a one-click "Assign to {label}" button when the vendor has exactly one active location, a shadcn `Select` (with an sr-only "Booth for this label" label) + confirm button when there are 2+, and nothing when there are none. Calls `assignPrintLocation`.
- `actions.ts` - `reprintJob(jobId)` server action: confirms the job belongs to the calling vendor and is `failed` or already `printed`, resets it to `queued` via `updatePrintJobStatus` (which stamps `requeued_at`, restarting the 30-minute expiry), requires label access first (upgrade message when denied, generic error when the lookup fails, so a lapsed vendor cannot reprint old jobs), hands it to `dispatchJob` so a 4G printer gets it straight away (polling printers and bridges pick it up on their next poll), logs an `admin_audit` entry, and calls `revalidatePath("/dashboard/history")` so the table reflects the new status without a manual reload. `assignPrintLocation(jobId, locationId)` is a separate sibling action that atomically requires a queued job without a booth, touches only `location_id` and `requeued_at` (so a job that waited a long time without a booth does not expire the moment it is routed), then dispatches it the same way, for assigning a booth to a job without one. It writes through the service-role client (print_jobs has no UPDATE grant for `authenticated`), first verifying `locationId` belongs to the calling vendor via a `print_locations` lookup scoped by `vendor_id`; also revalidates `/dashboard/history`. When the job carries the kit's `location_ref`, the action then saves a `location_aliases` row (vendor, kit, ref to booth) and routes every other queued, unrouted job of that vendor with the same kit and ref to the same booth, dispatching each. That step is best effort and never undoes the assignment. `page.tsx` runs `sweepVendorJobs` before reading, which fails expired unrouted jobs (reason `unrouted`) and times out stale routed ones. `failure-reason-copy.ts` has plain copy with a next step for every reason.
- `reprint-button.tsx` — client component wrapping `reprintJob` with a pending state and a success/error toast.
- `cancel-job-button.tsx` — client "Cancel" button (44px tall) on each `queued` row in both table and cards; calls `cancelQueuedJob`.
- `cancel-all-button.tsx` — client "Cancel all queued" button behind an `AlertDialog` that states the count; hidden when `page.tsx` counts no queued jobs. Calls `cancelAllQueuedJobs`.
- `cancelQueuedJob(jobId)` / `cancelAllQueuedJobs()` in `actions.ts` fail queued jobs with reason `cancelled` through `updatePrintJobStatus` with `expectedStatus: "queued"` and the vendor id, so a printer that claims the job first wins ("already sent to the printer") and the kit callback and batch status run as for any failure. Cancel-all covers only the session vendor's queued jobs, leaving out bench jobs, and returns the count cancelled. A cancelled job can be reprinted.

`failure-reason-copy.ts` keeps its fallback sentence module-private; callers go through the reason lookup. Test prints have no Reprint button, so `failureReasonText(reason, true)` ends each sentence with "Send another test from Printers." Staff can cancel a label too, so the text for a cancelled label does not say who cancelled it.

## Parent

See [../README.md](../README.md).

Reprint compares the observed terminal status and both sent/requeue timestamps
in its conditional write. A delayed request from an earlier printed attempt
cannot enqueue another print after a newer attempt reaches the same status.

The page's tab title is "History", matching its heading.

`reprintJob` and `assignPrintLocation` parse their job and booth ids as UUIDs before any session or database call.

`reprintJob` refuses a job whose payload is `{}` (cleared by the 90-day retention purge) with a "no longer be reprinted" error rather than printing a blank label.

Batch labels appear as individual jobs, so a missing or failed label can be inspected and reprinted separately.

The History header (the shared `@merqo/ui` `PageHeader`) carries a "Label history" eyebrow.

When label access is denied, `reprintJob` also returns `upgradeUrl` (the merqo dashboard) and `ReprintButton` shows the message in the toast with a real upgrade link. The `error` text is unchanged.

History controls take `Button`, `Select`, `Badge` and `cn` from `@merqo/ui/primitives`; the assign-location `Select` trigger is 44px on touch screens.

`ActionResult` and `useAsyncAction` come from `@merqo/ui` (`@merqo/ui/kit-api` for the type); the Upgrade link uses `merqoUpgradeUrl` from `@/lib/upgrade-url`.

`loading.tsx` is the route's skeleton, built from the shared `Skeleton` and `ListSkeleton`, using the page's uncapped column so the layout does not jump when data arrives. Its header, search and filter blocks take the same heights and margins as the real ones, including the taller filter on touch screens; the shared skeleton pulses only when motion is allowed.

## Width

The page column is `PageContainer` width `full`: uncapped, filling the layout, like the Overview.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

After a booth is assigned, the toast says the label is being sent to that booth's printer, because the assign action requeues the job and dispatches it straight away.

The page and its `loading.tsx` wrap in `PageContainer` at width `full` from `@merqo/ui`; do not add a `max-w-*` class here (`../page-width.test.ts` guards it).

Assigning a booth gives the chosen label and the others it moves one shared
`requeued_at`, then sends them after the response in label order.
