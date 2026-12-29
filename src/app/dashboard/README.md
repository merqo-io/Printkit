# dashboard

## Purpose

The authenticated vendor area (`/dashboard/*`).

## Contents

- `layout.tsx` — `DashboardLayout`, the ancestor of every route below.
  Gates access via `getVendorSession()` (`@/lib/vendor-session`, which also
  bounces a stale legal acceptance to `/legal/accept`), resolves
  the vendor's stall name via `getOrCreateVendorProfile`
  (`@/lib/merqo-vendor-profile`) and turns it into the account label with
  `@merqo/ui`'s `accountLabel` (stall name, else name, else email local part),
  passed to the nav as `accountName`, then wraps everything in `bridge/bridge-provider.tsx`'s `BridgeProvider` (so a Bluetooth connection survives navigation between dashboard pages) and wraps `children` in
  `dashboard-nav.tsx`'s `DashboardNav` and a `max-w-7xl` `<main>`, followed by
  `components/site-footer.tsx`'s `SiteFooter` (the compact `@merqo/ui`
  `Footer`, which carries the Terms/Privacy links; sign-in link off).
  The layout is a full-height column: nav, `main` (grows to fill), then
  `SiteFooter`, so the footer sits at the bottom of short pages instead of
  under the content. Nav and footer are hidden when printing. On phones, while the label designer (`[data-designer-phone]`) is open, the footer is hidden and `main` loses its vertical padding so the page is exactly one viewport tall.
- `festive-plain.tsx` — `isFestivePlain(path)` and `FestiveUnlessPlain`, which keep the festive decorations off the label designer. See [Festive decorations](#festive-decorations).
- `loading.tsx` — the placeholder shown while a dashboard page reads printers and jobs on the server: a header built from the shared `@merqo/ui/primitives` `Skeleton` and two rows from the shared `ListSkeleton`, which carries the `role="status"` announcement. It and the Overview (`page.tsx`) add no width cap of their own, so they fill the layout's `max-w-7xl` like the other merqo kits; History, Printers and the error boundary do the same; form/flow sub-pages such as Bridge use the `form` width.
- `printers/`, `history/`, `printers/designer/`, `printers/setup/` and `bridge/` each have their own `loading.tsx` skeleton using the page's width cap; `not-found.tsx` is the dashboard-scoped 404 that keeps the nav and links back to the overview; `[...slug]/` is the catch-all that throws `notFound()` for unmatched URLs so they reach it.
- `error.tsx` — the error fallback for dashboard pages. It renders inside the layout, so the nav and footer stay, with "Try again" and a link back to the overview, and logs the error with `console.error`. "Try again" calls `retry()`, which re-fetches the failed segment from the server; `reset()` only re-renders the cached payload, so a Server Component error would come straight back. It does not catch an error thrown by `layout.tsx` itself: that reaches the root `src/app/error.tsx`. Proven in a real browser by `e2e/dashboard-states.spec.ts` through `src/app/dev/ui-states/`.
- `dashboard-nav.tsx` — `DashboardNav` (Get help and Feedback adapters come from `src/lib/account-menu-wiring.ts`): composes `@merqo/ui`'s shared
  `DashboardNav`/`AccountMenu` — same shared-component contract every
  sibling kit uses. It passes no `LinkComponent`: the root layout's `AppLinks` provides `next/link`. Owns the PrintKit wordmark, the Overview/Printers/History
  nav links, active-route highlighting, and thin throw-adapting wrappers
  around `submitFeedbackAction`/`submitSupportMessageAction`
  (`@/app/actions/{feedback,support}`), which both return a
  `{success, error}` result rather than throwing, while the shared
  component's `onSubmit`/`onFeedbackSubmit` contract needs a promise that
  rejects on failure. `vendor.subtitle` (not just `vendor.name`, which
  only feeds the avatar's initials) carries the visible vendor name — see
  `AccountMenuProps` in `@merqo/ui`. No plan/tier/tour concept exists in
  PrintKit yet, so those optional shared-component props are omitted.
  It turns on the account menu's `festiveSwitch` and hangs `FestiveMotif` beside the wordmark link.
  `extraLink` adds a "Bluetooth guide" entry to the avatar menu, pointing at
  `/guides/bluetooth-printers`. `textSizeKey="printkit:scale:dashboard"` adds the shared "Text size · 100%" submenu (preset radio list, 75-200%) under the account menu's "Preferences" group; it is the only owner of the root font size under `/dashboard`. The layout's `<main>` uses QKit's
  `max-w-7xl px-5 py-7` rhythm.
- Plan notice: Overview, Printers, Choose a printer and Set up a printer show `LabelsPlanNotice` (`@/components/labels-plan-notice`) under the header when the vendor has no label access.
- `page.tsx` — the Overview: it first runs `sweepVendorJobs` so every read sees settled statuses (a sweep error is logged, not thrown); then a "Needs a booth" warning `Alert` when unrouted jobs exist, the failed and waiting label notices, the first-run panel until a label has printed, one `PrinterStatusRow` per booth (with a "Design label" link to the designer) in a `Panel`, and the five most recent jobs. `hasPrintedJob` (`@/lib/print-jobs-list`) decides whether the last first-run step is done, so a printed job older than the five shown still counts. Its title (page heading and tab title) matches the nav label.
- `first-run-panel.tsx` — `FirstRunPanel`: three numbered steps (booth, printer, first label) with done marks; the first open step gets the magenta mark. A step is done only when every earlier step is done too. Renders nothing once all three are done. Drawn with the shared `SetupStepsEmpty`. Step 1 links to QKit at `NEXT_PUBLIC_QKIT_URL` when that is an http(s) URL, otherwise at `https://qkit.merqo.io`. While step 1 is open and an `email` prop is given (the signed-in account, from `page.tsx`), a muted line under it reads "Signed in as <email>. Use the same account in QKit.", since a PrintKit/QKit account mismatch looks exactly like printing being off.
- `auto-refresh.tsx` — `AutoRefresh`: client component built on the shared `usePolling` (`refetchOnFocus`) that calls `router.refresh()` every 60 s (or its `intervalMs` prop) and when the window regains focus, never while the tab is hidden and not on mount. While the Bluetooth bridge is connected (paused included) `bridge/use-bridge-safe-refresh.ts` first calls `checkSession` with `gate` and refreshes only on "ok": a signed-out or stale-terms refresh would redirect to `/login` or `/legal/accept` and drop the printer. Without a connected printer there is no extra request Reusable on other pages.
- `failed-jobs-notice.tsx` / `failed-jobs-notice.dom.test.tsx` — `FailedJobsNotice`: warning `WarningNotice` saying N labels did not print in the last 24 hours, with a See failed labels button to `/dashboard/history?status=failed`. Renders nothing for zero; there is no dismiss, it clears as labels are reprinted or age out. Fed by `countFailedJobs` (`@/lib/print-jobs-list`).
- `waiting-jobs-notice.tsx` / `waiting-jobs-notice.dom.test.tsx` — `WaitingJobsNotice`: warning `WarningNotice` (`role="note"`) saying N labels are waiting because the printer is not connected, that labels older than `JOB_EXPIRY_MS` (30 minutes) are dropped, and a Connect your printer button to `/dashboard/printers`. Renders nothing for zero. Fed by `countWaitingJobs` (`@/lib/waiting-jobs`).
- `unrouted-jobs-notice.tsx` / `unrouted-jobs-notice.dom.test.tsx` — `UnroutedJobsNotice`: the warning `WarningNotice` (`role="note"`) whose linked "Needs a booth (N)" leads to `/dashboard/history?unrouted=1`, followed by a plain sentence saying those orders did not print. Renders nothing for a count of zero. Also rendered by `src/app/dev/ui-states/unrouted/` for the e2e check.
- `dashboard-nav.dom.test.tsx` — RTL/jsdom test: `isActive` route matching, exactly one `aria-current` link, renders the wordmark and
  vendor name.
- `layout.dom.test.tsx` — RTL/jsdom test: renders the nav (mocked) with
  the vendor's stall name, plus the page `children`.
- `job-status-badge.tsx` / `job-status-badge.dom.test.tsx` — shared status
  badge (queued/sent/printed/failed) used by `history/`'s table. Renders via
  `@merqo/ui`'s shared `StatusBadge` (dot + bordered pill), replacing the old
  plain shadcn `Badge`; each status's `className` maps to this repo's own
  brand tokens (`magenta`/`destructive`/`flow`/`secondary`) rather than raw
  Tailwind color literals.
  Status colours: queued `secondary`, sent `info-text`, printed `success-text`, failed `destructive`.
- `page.tsx` / `page.dom.test.tsx` — dashboard overview: fetches
  `listActiveLocations` (`@/lib/print-locations`) and renders one
  `PrinterStatusRow` per active location (empty-state message when there are
  none), a QKit connection info card, an unrouted-print-jobs callout (from
  `countUnroutedJobs`, `@/lib/print-jobs-list`) linking to
  `/dashboard/history?unrouted=1` when the count is above zero, and recent
  print jobs via `JobHistoryTable` (limited to 5 jobs), passing the same
  `listActiveLocations` result down so unrouted rows get an assign control.
  `JobHistoryTable` renders cards below `sm`, so the dom test's empty-state
  assertion reads the "No labels yet." headline.
- `history/` — vendor-facing print job history — see its own README.
- `bridge/` — Bridge-mode runtime (Web Bluetooth pairing, auto-print,
  presence, wake lock) — see its own README.

## Festive decorations

During a festival run (Singapore dates, picked by `@merqo/ui`) `layout.tsx` shows `FestiveStrip` under the nav and `FestiveBackdrop` below the page content, and `dashboard-nav.tsx` hangs `FestiveMotif` beside the wordmark and turns on the account menu's `festiveSwitch`. The layout passes one `now` to all of them so they are in the server HTML. Outside a run they render nothing.

The label designer (`printers/designer`) shows the label as it will print, so it gets no strip, pattern or ornament. The path is checked in client components (`festive-plain.tsx`) because this layout does not re-render between dashboard pages, and the check also runs in the server render, so nothing shifts on load. The account menu choice stays available there.

`main` is a flex column so the backdrop can take the room left over, and goes back to a block in print. A page that returns a root centred with `mx-auto` also needs `w-full` (`PageContainer` has it).

## Connectivity

`src/proxy.ts` runs `updateSession` (session refresh + `/dashboard/*` →
`/login` redirect) on every request via `src/lib/supabase/middleware.ts`,
ahead of this `layout.tsx`'s own `getVendorSession()` check.
`dashboard-nav.tsx`'s sign-out button calls `actions/auth.ts`'s
`signOutAction`, passed down from `layout.tsx`.
`page.dom.test.tsx`'s `listActiveLocations` mocks now include each
location's `source_ref`, matching `@/lib/print-locations`' return shape —
see `bridge/README.md` for what reads it.

`first-run-panel.tsx` keeps `isFirstRunComplete` module-private: only the panel itself decides when to hide.

## Parent

[app](../README.md)

Overview and printers pages share `listLocationPrinterSummaries`, which batches the verified vendor's active-booth printer summaries instead of one query per booth.

The Overview header (the shared `@merqo/ui` `PageHeader`) carries a "Your booths" eyebrow once the vendor has a booth (hidden before, so the first-run panel stands alone). Its booth list shows each printer's status only; the per-booth "Design label" link was removed (the designer is reached from Printers).

Dashboard pages import their shadcn primitives and `cn` from `@merqo/ui/primitives`.

The shared `@merqo/ui` `Wordmark` always sets a size class, so `DashboardNav` and the other wordmark callers pass their own `text-*` size (`text-3xl` in the dashboard nav).

## Page widths

Pages use two `PageContainer` widths inside the `max-w-7xl` layout: `full` (no cap) for the overview and list pages (`printers`, `history`) and `printers/designer`, and `form` (`max-w-lg md:max-w-4xl`, centred) for form/flow pages (`printers/new`, `printers/setup`, `bridge`). `error.tsx` and `loading.tsx` add no cap and fill the layout.

- `design-label-card.tsx` — `DesignLabelCard`, the Overview next-step card shown when a booth has a printer but no active label design (`hasStickerDesign` in `@/lib/sticker-design-status`). It links to the designer with the first printer booth's `?location=`, since the designer 404s without one when a vendor has several booths.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

Overview shows the shared offline hint, with a "Go to Printers" link, under any booth whose printer is offline. The link has a phone-sized tap area (see `PrinterOfflineHint`).

The first-run panel's printer step links to the printer picker (/dashboard/printers/new), and its last step links to the Printers page and names the "Print test label" button there.

Overview's "Needs a booth" count sweeps expired unrouted orders first, and its notice says that choosing a booth once teaches PrintKit that booth.

`page-width.test.ts` fails when any `page.tsx` or `loading.tsx` below this folder contains a literal `max-w-*` class (via `@merqo/ui`'s `findPageWidthViolations`). Every page and its skeleton wrap in `PageContainer`: `full` (data and list pages: overview, printers, history, designer) or `form` (a centred column: bridge, printers/new, setup, virtual). A page and its `loading.tsx` use the same width so the skeleton does not jump; a route with no `loading.tsx` of its own falls back to its parent's, so `printers/new/loading.tsx` exists to keep the form width.

`layout.tsx` exports `maxDuration = 300` for every dashboard page and server
action, since several of them can start a 4G queue drain after responding
(see `src/lib/README.md`).
