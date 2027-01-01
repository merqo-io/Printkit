# lib

## Purpose

Framework-agnostic logic: auth/session helpers, shared types, and small
utilities. One subfolder (`supabase/`) groups the DB client cluster;
everything else sits flat here.

## Contents

- `with-logging.ts`: `withLogging(handler)` for route handlers; logs method,
  path, status, duration and request id, never query strings, headers or
  bodies.
- `device-credentials.ts` — mints a printer's device credential and
  `hasDeviceCredential(printerId)`, which reports whether one is stored. Only
  the digest is kept, so setup uses it to tell "address already made" from
  "never made one" rather than trying to show the address again.
- `types.ts` — the `Database` interface, generated via
  `supabase gen types typescript --local --schema printkit` (see the
  `supabase-migrate` skill) and regenerated after any schema change. Satisfies
  Supabase's `GenericSchema` constraint with proper `Tables`, `Views`, and
  `Functions` typing for the `printkit` schema. The `showcase_vendors` table
  type lives in `admin/showcase.ts` and is only referenced here; keep that
  reference when regenerating.
- `site-url.ts` — `publicSiteUrl()`: the absolute origin a printer can
  reach PrintKit on (`PRINTKIT_PUBLIC_URL`, else Vercel's production or
  deployment host), or null. Used for a CloudPRNT printer's address, the status API's `manage_url` and
  Feie's callback URL; null rather than "" so nothing hands a device a
  relative URL.
- `manage-url.ts` — `locationManageUrl(requestOrigin, location, hasPrinter)`:
  the absolute PrintKit page a vendor should open for one location (the
  printers list, the picker, or that location's row), returned by
  `GET /api/v1/print-locations/status` as `manage_url` so no calling kit
  builds a PrintKit path. `locationRowId(id)` is the row's element id,
  shared with the printers page so the link and the row cannot drift.
- `auth-return.ts` — `authNextCookie(next, secure)`: the `document.cookie`
  string that saves the login page's return path as `printkit_auth_next`
  (`Path=/auth`, `Max-Age=600`, `SameSite=Lax`, `Secure` on https), or
  clears it for a null `next`. `/auth/callback` reads and clears it for Google sign-in and password reset.
- `password-change.ts` — `passwordChangeSchema`: a non-empty new password that matches its confirmation. It states no length or character rule; Supabase owns the policy and `weakPasswordMessage` surfaces its verdict.
- `recovery-window.ts` — the password-reset recovery window, including `setRecoveryWindowCookie`, which both `/auth/callback` and `/auth/confirm/verify` use to open it.
  `mintRecoveryWindow(sessionId)` returns `<expiresAt>.<hmac>`, an
  HMAC-SHA256 (keyed by `SUPABASE_SECRET_KEY`) over the Supabase session id
  and a 15-minute expiry. `verifyRecoveryWindow` checks it with a
  timing-safe compare. `getRecoveryState(supabase)` reads the verified
  session id from `getClaims()` and the `printkit_recovery` cookie, then
  returns `ready`, `expired` or `failed`. `recoveryWindowCookieOptions`
  sets httpOnly, secure, `sameSite=lax`, `path=/reset-password`.
- `legal-gate.ts` — `checkLegalAcceptance(email)`/
  `requireCurrentLegalAcceptance(email)`. PrintKit owns no acceptance
  record — merqo does — so currency is a bearer-authed (`MERQO_CUSTOMER_SECRET`)
  `GET /api/merqo/legal-status` call, cached in the new `legal_check_state`
  table (migration `0007`) for 5 minutes to keep the call off every gated
  render. Fails closed (returns `false`/redirects to `/legal/accept`) on a
  missing secret. When merqo gives no answer (unreachable, non-2xx or a
  malformed body), a current acceptance cached under 24 hours ago still lets
  the vendor in; otherwise it fails closed. A failed cache write is logged and ignored, so it never gates a
  vendor whose acceptance was just confirmed current.
  `requireCurrentLegalAcceptance` is a no-op when `email` is falsy (the
  caller already handled the no-session case) and redirects a stale vendor to
  `/legal/accept` otherwise.
- `kit-auth.ts` — `hashApiKey`/`verifyKitAuth`: bearer-secret verification
  for calling kits, checked on every `/api/v1/*` route before any DB access.
- `print-jobs.ts` - `createPrintJob(input)`: first checks label access
  (403 `labels_not_entitled`, 503 on a failed lookup), then inserts a queued `print_jobs`
  row via the service client and returns its `id`. `(source_kit, source_ref)`
  is unique, so a retried call for the same source order returns a clean
  `{ok:false, status:409}` instead of a generic 500. An optional
  `input.jobType` is passed through to the insert (defaulting to `'label'`
  when omitted, since the DB column's own default still only accepts that
  value) — this keeps the function's own shape from hardcoding one job
  type ahead of the DB constraint widening. An optional
  `input.locationRef` is resolved via `print-locations.ts`'s
  `resolveActiveLocation`, but only used when the resolved location's
  `vendor_id` matches `input.vendorId` (it isn't itself vendor-scoped —
  a cross-vendor match is treated as unresolved rather than routing the
  job somewhere no bridge of the real owning vendor will ever see it).
  When `location_id` is still null after that (ref omitted, unresolved,
  or cross-vendor), `listActiveLocations` is checked as a fallback: a
  vendor with exactly one active location has no routing ambiguity, so
  the job auto-delivers there; zero or 2+ active locations leaves it
  truly unrouted (`location_id: null`). Between the direct match and that
  fallback, `resolveLocationAlias` (print-locations.ts) looks up a booth the
  vendor chose earlier in `location_aliases`; the job's original
  `location_ref` is stored on the row so a later assignment can teach that
  alias. Before inserting, `sweepUnroutedJobs` fails the vendor's expired
  unrouted jobs. Both the resolve and the fallback
  are best-effort — a missing ref, an unresolved/cross-vendor match, or
  either lookup throwing is a no-op, never a rejection.
  `updatePrintJobStatus(jobId, status)`: the single choke point for
  changing a row's status — updates it, then (on a terminal status,
  `"printed"`/`"failed"`) calls `notifyKitPrintStatus` with the row's own
  `source_kit`, kit-agnostic — no longer hardcoded to QKit. Called by
  `history/actions.ts`'s `reprintJob` and `bridge/actions.ts`'s
  `reportPrintResult`, both of which check the calling vendor owns the job
  first. Its optional write conditions (including `vendorId`, which scopes the
  write to the owning vendor) are applied by `applyConditions`. A failed
  result carries `code`: `not_updated` when no row matched (a lost race), or
  `batch_unread` when the row changed but its batch status could not be read.
  Failing with reason `cancelled` (a vendor cancel) skips the `print_failed`
  ops event.
- `print-locations.ts` — `print_locations` CRUD via the service client
  (RLS is bypassed, so each function's `.eq(...)` vendor/id scoping is the
  real authorization boundary, not defense in depth).
  `createOrUpdatePrintLocation(args)`: upserts on `(source_kit, source_ref)`.
  `resolveActiveLocation(sourceKit, sourceRef)`: looks up an active location
  by `(source_kit, source_ref)` only — not vendor-scoped, so callers (see
  `print-jobs.ts`) must check the returned `vendorId` themselves before
  trusting the match. `listActiveLocations(vendorId)`: a vendor's active
  locations (`id`, `label`, `source_ref`), oldest first, without the admin's
  bench booths; also backs
  `print-jobs.ts`'s single-active-location auto-delivery fallback and
  `dashboard/bridge/page.tsx`'s `?booth=` deep-link matching (against
  `source_ref`, the calling kit's own opaque location id). All three fail open
  (`[]`/`null`/a `{ok:false}` result plus a logged error) on a query error,
  never throwing.
- `print-history.ts` — `listPrintHistoryPage`: 50 jobs per page behind a validated `created_at`/`id` cursor; throws on query errors and on a repeated cursor (compared as strings, so microsecond-apart batch labels page correctly). The `unrouted`, `failed` and `search` options filter in the database; `failed` has no time window. `search` matches `payload` customer name or order number; `parseHistorySearch` reads `?q=`, dropping a leading "#" and capping at 64 characters, and keeps that text apart from a term whose wildcard and filter-syntax characters are replaced with `_`. `isHistoryCursor` lets the history page drop a malformed cursor instead of throwing.
- `failed-labels.ts` — `failedLabels(query)`: narrows a `print_jobs` query to `failed` labels that were not cancelled (rows with no reason included), leaving out test and bench jobs. Shared by `countFailedJobs` and the History "Failed" filter.
- `waiting-jobs.ts` / `waiting-jobs.test.ts` — `countWaitingJobs(supabase, vendorId, offlineLocationIds)`: queued routed jobs at booths whose printer is not online, read with the vendor session client.
- `reprint-all.ts` — `selectReprintable(supabase, vendorId)`: what "Reprint
  all failed" requeues, read with the vendor session client: `failedLabels` in
  the 24-hour window, purged payloads left out, oldest first, at most
  `REPRINT_ALL_LIMIT` (100). Labels without an active booth are only counted.
  Returns `null` on a read error. Used by the History page and its action.
- `requeue.ts` — `requeueOrder`, behind `POST /api/v1/print-jobs/requeue`:
  finds a kit's order (batch, single label or receipt pair), gives unrouted
  jobs a booth and requeues only the failed ones. `requeueFailedJobs(vendorId,
jobIds)` is its single-statement write, which reads each batch's status once
  and never re-sends a "failed" callback; the caller leaves out purged jobs
  (`isPurged`). Staff reprint on `/admin/support` uses both; "Reprint all
  failed" uses `requeueFailedJobs`.
- `print-jobs-list.ts` — `listPrintJobs(supabase, vendorId)`: the vendor's
  own job history, newest first, narrowed to the `PrintJob` type (`status`/
  `job_type` as real literal unions instead of the generated `string`),
  with each row's booth embedded via `select("*, print_locations(label)")`
  (`print_locations: { label } | null` on `PrintJob`, null when
  `location_id` is null). `countUnroutedJobs(vendorId)`: count of the
  vendor's `queued` jobs with a `null location_id` — jobs that never
  resolved to a print location — used by the dashboard overview's
  unrouted-jobs callout. Fails open (returns `0`) on a query error, same
  convention as `listPrintJobs`. `countFailedJobs(vendorId)`: count of the
  vendor's failed labels (`failedLabels`) queued or requeued in the last 24
  hours (`recentlyQueuedFilter`, shared with
  `reprint-all.ts`), for the Overview notice; returns `0` on a query error. `hasPrintedJob(vendorId)`: whether the
  vendor has any `printed` job (one-row query), used by the overview's
  first-run steps; returns `false` on a query error.
- `print-job-payload.ts` — `payloadField(payload, key, fallback = "Not given")`:
  the one place that defensively narrows a string field out of a
  `print_jobs.payload` jsonb value, shared by the history table's display
  columns and the bridge's auto-print label extraction.
- `label-image.ts` — `fetchLabelCanvas(jobId)`/`fetchSampleLabelCanvas(locationId)`/
  `pngToCanvas(blob)`: browser-side, the bridge's only image handling now
  that no device draws its own label. Each download attempt is limited to 15 s, and network errors, timeouts and 5xx are retried twice; `LabelError` says whether the download or the drawing failed. It downloads the PNG the server
  rendered and decodes it into the canvas `niimbluelib` encodes, so a
  Bluetooth printer produces the same label as every other connector.
- `printer-info-copy.ts` — `INFO_COPY` (includes `tests_offline`, the offline test-panel reason)/`BLUETOOTH_WARNING`/`PRINTER_CHOICE_ADVICE`/`BLUETOOTH_ONLY_ADVICE` (the picker's advice when no listed printer works alone): the
  plain-language explanation behind every badge, icon and filter a vendor
  meets while choosing a printer. One module because the same fact has to
  appear on the picker, in a setup wizard and in the Bluetooth guide, and a
  vendor deciding what to buy should not meet three wordings of it. The
  `test_label`/`test_receipt` topics are the (i) tooltips beside the test
  buttons on a printer card, so those descriptions are not shown inline.
  `BLUETOOTH_WARNING` is also shown on the public guide, so it states the
  second device a Bluetooth printer needs and does not point vendors to a
  printer they cannot pick in production.
- `ops-events.ts` — `recordOpsEvent(supabase, event)` appends one
  `ops_events` row (`print_failed` or `webhook_rejected`), truncating `ref`
  and `code` to 64 characters. It never throws: a failed insert logs
  `ops_events insert failed` with the error code and returns, so a failing
  request keeps its own error. `summarizeIncidents(supabase, vendorId,
sinceHours = 72)` groups the window's events with the jobs queued or sent
  for over 10 minutes (`print_stuck`, `not_claimed`/`not_confirmed`) into
  per-kind `{kind, count, lastAt}` and the 10 newest `recent` rows; it throws
  on a failed read. Reads are capped (1000 events, 200 stuck jobs). Bench jobs
  are never counted as stuck.
- `merqo-print-jobs.ts` � `readPrintJobs`: the query and mapping behind `GET /api/merqo/print-jobs`. Newest-first jobs joined to location label, printer name and vendor email (one query each for locations and printers), plus last-24h counts per status. Bench jobs are left out of both.
- `merqo-vendor-activity.ts` — `computeVendorActivity(stats, summary)`: the
  pure payload behind `GET /api/merqo/vendor-activity`. `plan` is always null
  (PrintKit has no paid tier) and `active` means at least one printer. Status
  bands, first match wins: `stuck` (any stuck job), `attention` (30-day
  failure rate at or above 20%), `new` (no job yet), `quiet` (no job in 30
  days), else `healthy`. A null `summary` omits `incidents`/`recent`.
- `merqo-vendor-metrics.ts` — `computeVendorMetrics(counts, now)` and
  `sevenDayWindowStart(now)`: the pure payload and Singapore-day window behind
  `GET /api/merqo/vendor-metrics`.
- `merqo-auth.ts` — `bearerOk(request)`: constant-time check of merqo's
  bearer token against `MERQO_METRICS_SECRET`; `provisionBearerOk(request)`
  does the same against `MERQO_PROVISION_SECRET` for merqo's state-changing
  pushes.
- `merqo-entitlement-contract.ts` - `entitlementPayloadSchema` / `EntitlementPayload`:
  the Zod wire contract for merqo's entitlement push, identical in every kit.
- `vendor-entitlement.ts` - `vendorHasLabelAccess(vendorId)`: calls the
  `vendor_has_label_access` SQL helper (live paid entitlement or running event
  pass). Returns `null` on a failed lookup so callers fail closed.
  `LABELS_NOT_ENTITLED` is the stable `labels_not_entitled` error code, and
  `LABELS_UPGRADE_MESSAGE` is the dashboard copy shown by `sendTestPrint` and
  `reprintJob` when access is denied.
- `platform-admin.ts` — `isPlatformAdmin(userId)`: service-role lookup in `printkit.admins`; fails closed on any error. Gates the staff portal.
- `admin/` — the staff portal's gate, reads and writes; see its own README.
- `list-all-users.ts` — `listAllUsers(supabase)`: every auth user across
  `listUsers()` pages (1000 per page, 50-page ceiling), for the email lookup.
- `source-encoding.test.ts` - fails the suite when any `src` ts/tsx file contains a U+FFFD replacement character (a mis-saved "×" or "…").
- `test-print-payload.ts` - `buildTestPrintPayload`: the payload of a dashboard test label. With a valid saved design for the booth it carries `_printkit_sticker_template` plus a sample order (#001, Alex, Kopi, booth name), so `renderSnapshotLabel` draws the design exactly like a live order; otherwise the plain "#TEST" payload. It returns `{ payload, designIgnored }`: the snapshot is the raw saved JSON (as `create_label_batch` freezes it, not the Zod copy), and `designIgnored` is true when a saved design could not be read or no longer validates, so the designer can say the default label was printed. Feie (`vendor_cloud`) printers ignore the snapshot and print the standard label. The sample order and the no-design fallback carry a queue position, as real orders do.
- `test-print-send.ts` - the test sends shared by the vendor Printers actions and the admin virtual printer: the booth's printer read (vendor and location), the 15 s cooldown per booth and source kit, the label and receipt pair inserts, dispatch and the offline flag. It checks no access or plan; the caller decides who may send.
- `test-print.ts` - `TEST_PRINT_SOURCE_KIT` / `isTestPrint`: the `source_kit` of dashboard test labels; `notifyKitPrintStatus` returns early for it and for bench jobs. `BENCH_SOURCE_KIT`: the `source_kit` of the admin's bench booths and their jobs, excluded from vendor booth lists, job lists and history, failure logging (`ops_events`), admin Overview figures and merqo's reads. `test-print.test.ts` pins both values and checks `scripts/create-kit-key-input.mjs` refuses them as kit slugs.
- `kit-callback.ts` — `notifyKitPrintStatus(kitSlug, sourceRef, status)`:
  outbound callback on job status change, kit-agnostic —
  looks the calling kit's `callback_url`/`callback_secret` up from
  `kit_api_keys` (`0006_kit_api_keys_callback.sql`) instead of assuming
  QKit via env vars, and no-ops silently if either is unset (not every
  calling kit needs a callback). Never throws; every failure (lookup error,
  missing config, network error, non-2xx) is swallowed after a log line.
  A network error, timeout, 429 or 5xx is retried twice (after 0.5 s and 2 s,
  and no attempt starts past 10 s); any other 4xx is not. Re-sending is safe
  because the receiver is idempotent per `attempt_at`. A repeated request for
  an existing single-label or batch order replays a terminal outcome.
  The secret is sent only to an `https:` URL with no embedded credentials;
  any other stored address is skipped and logged.
  The body names the job `source_ref`; `order_id` carries the same value
  for a receiver that still reads that name.
- `vendor-session.ts` — `getVendorSession()`: shared dashboard auth guard
  (gets a session-scoped Supabase client and the authenticated user,
  redirects to `/login` if none, then bounces to `/legal/accept` via
  `requireCurrentLegalAcceptance` — see `legal-gate.ts` above — if the
  vendor's terms/privacy acceptance is stale). This is PrintKit's single
  vendor-gate entry point (`dashboard/layout.tsx` calls it), so the legal
  check lives here once rather than duplicated per call site.
  `getSignedInSession()` is the sign-in-only check for the bridge's server
  actions: it returns `ok`, `signed-out` or `unavailable`, never redirects and
  skips the terms gate. `isAuthUnavailable(error)` is shared with
  `api/bridge/session`.
- `merqo-rpc.ts` — shared `.schema("merqo").rpc(...)` caller for every cross-kit `merqo.*` RPC below.
- `merqo-vendor-profile.ts` — `getOrCreateVendorProfile`/`upsertVendorProfile`, the shared vendor display-name source used by `dashboard-nav.tsx`.
- `merqo-vendor-feedback.ts` — `submitVendorFeedback`, backs `AccountMenu`'s required `onFeedbackSubmit`.
- `merqo-support.ts` — `submitSupportMessage`, backs `AccountMenu`'s required `getHelp` (form mode).
- `niimbot-print.ts` — `connectPrinter`/`printLabel`/`disconnectPrinter`/`onPrinterDisconnect`, a thin wrapper around `@mmote/niimbluelib`'s `NiimbotBluetoothClient`/`ImageEncoder`. A B1 on real hardware prints the label and then never sends the "page done"/"job done" packets, so an acknowledgement timeout _after_ the page was sent counts as printed (reprinting a label that already came out is the worse failure); every other error still fails the job. `printLabel`'s optional `model` param (defaults to `niimbot-model.ts`'s `DEFAULT_NIIMBOT_MODEL`) looks up that model's `printDirection` instead of hardcoding the B1's `"top"` inline (the label bitmap itself now arrives from the server, so nothing about label size lives on the device). `niimbot-print.test.ts` mocks the `NiimbotBluetoothClient` constructor with a `function` expression (not an arrow) so `vitest` 4 can call it with `new`. `onPrinterDisconnect(client, onDrop)` subscribes to the client's `disconnect` event (printer switched off, out of range, or taken by another device) and returns the unsubscribe function.
- `niimbot-model.ts` — `NIIMBOT_MODELS`/`DEFAULT_NIIMBOT_MODEL`: per-model print config, one entry (`B1`) today — `niimbluelib` itself already supports other NIIMBOT models, so adding a second one here is a config entry, not a code change in `niimbot-print.ts`.
- `printer-catalog.ts` — `PRINTER_CATALOG`/`getCatalogEntry`/`listCatalog`/
  `catalogName` (brand and model, or just the model when the brand is empty, as for the virtual printer)/`worksWithIpadAlone`/`isReceiptPrinter` (`kind: "label" | "receipt"`; receipts carry `paperWidthMm`, and `labelWidthMm`/`defaultLabelMm` hold the printable width and a nominal height; the virtual printer stays `label`)/`recommendationTier`/`isRecommended`/`compareRecommended`.
  Recommendation follows what the vendor lives with, not the connector:
  tier 1 works with an iPad alone and costs nothing after purchase (any WiFi
  printer, Star or Feie WiFi), tier 2 works alone but has a running cost
  (`monthlyCost: "data_plan"`, a 4G SIM), tier 3 needs a helper device.
  Cheapest first within a tier, then easiest setup. Only tier 1 gets the
  "Recommended" badge. The catalog is the static list of supported printer models and what
  each needs (connector, driver, connectivity, whether a helper device is
  required, label width range, setup effort, price band, and a
  `hardwareVerified` flag (`true` only for the NIIMBOT B1; others stay `false` until a real unit passes the
  hardware gate). Code, not a table: a model is only selectable once its
  driver exists. In production (`VERCEL_ENV`) only `hardwareVerified` entries are offered: `listCatalog({ verifiedOnly: true })` drives the picker and the setup action rejects the rest; existing printers keep working. `devOnly` keeps the `virtual` test printer out of the picker and setup in every environment; staff attach it from `/admin/virtual-printer`. `worksWithIpadAlone` is the single rule behind that badge and
  its filter, so the two can never disagree.
- `label-layout.ts` — `buildLabelLayout(payload, size)`: the
  device-independent description of one label (size in mm plus positioned
  text and QR elements). Text is carried whole; each default-label text also
  names its block, width and line limit for the raster driver to fit.
  Pure, so it is unit-testable without a canvas, and it is the one place
  label content changes: raster drivers render it through `label-raster.ts`,
  markup drivers translate it into their own tags.
- `receipt-payload.ts` — zod schema and `parseReceiptPayload` for the receipt
  v1 payload (`_printkit_receipt: "v1"`, order number, 1 to 100 items,
  optional customer, vendor, notes, display-only total and paid flag).
  PrintKit only prints the Paid/Unpaid text; it never handles funds.
- `receipt-job.ts` — receipt job helpers: the `:customer`/`:kitchen` source refs, the stored payload with its `variant`, and `buildJobReceipt`, which `render-job.ts` and the Feie service use (paper width from the catalog, 80 mm for the virtual printer). `print-jobs.ts` `insertReceiptPair` stores the pair idempotently. `buildJobReceipt` throws `ReceiptJobError` for an unparseable receipt or a label-only printer (the virtual printer is allowed), and `kit-callback.ts` sends the order ref with a `variant` for receipt jobs.
- `receipt-layout.ts` — `buildReceipt(payload, { variant, paperWidthMm })`:
  renderer-neutral blocks (text, two-column row, divider, qr, feed, cut) for
  a `customer` copy or a price-free `kitchen` copy on 58 or 80 mm paper.
  Text and row blocks are left unwrapped, since each renderer breaks lines its
  own way. `wrapReceiptToCells(receipt)` wraps them for the Feie printer to 32
  or 48 columns (fewer at larger sizes): it never splits a grapheme, CJK and
  emoji count double, and combining marks, joiners and variation selectors
  count nothing.
- `receipt-raster.ts` — `rasterizeReceipt(receipt)`: monochrome PNG at 203 dpi
  as tall as its content, 48 mm wide for 58 mm paper and 72 mm for 80 mm.
  Uses the fonts of `print-fonts.ts` and the thresholding of `label-raster.ts`; QR
  blocks are not drawn (no encoder bundled). `layoutReceipt` places the lines:
  text is made `printable` whole, then wrapped by measured width with
  `text-fit.ts` at full size, so long names take more lines. A row keeps its
  price on the first line and indents the rest by two cells. The font shrinks
  (to no less than 20 px) only for a single character or a price too wide for
  its line, which is then replaced or cut with an ellipsis. A character keeps at
  most four stacked marks. Lines are 32 px per size step,
  taller where Thai, Tamil, Arabic or emoji ink would reach into a neighbour.
- `label-raster.ts` — `rasterizeLayout(layout, dpi)`/`mmToPx(mm, dpi)`:
  draws a layout to a monochrome PNG with `@napi-rs/canvas`, thresholding
  every pixel to pure black or white because a thermal head has no grey.
  Text goes through `print-fonts.ts`. `layoutLabelBlocks(layout, dpi)` places
  the marked blocks of the default label, a left-aligned cup-sticker layout
  inside a 2 mm margin. The top group hangs from the top margin: the queue with
  the unit position at the right of the same row, the item (2 lines) and the
  options (newlines joined with ", "). The bottom group stands on the bottom
  margin: the order number, then the customer name (2 lines). Without an item
  the order number and name are larger and centred in the space left. Starting
  sizes are shares of the label's height and width, so they scale with size and
  dpi. Text shrinks to fit, down to 2.5 mm (bold under `MIN_REGULAR_PRINT_PX`):
  small texts first, then the item, the order number last. A 0.5 mm gap between
  the groups is kept where there is room. If the blocks are still too tall it
  cuts options lines, then item and name to one line, then the queue (only when
  it has its own row) and then the options; the order number and unit position
  always stay. A queue too wide to sit beside the unit position takes its own
  line above it.
  A block whose drawn ink reaches past Latin's (Thai, Tamil) gets taller lines,
  and each block is capped at 500 graphemes before fitting.
  Unmarked texts (the calibration label) print where the layout puts them.
  Feie markup cuts name, item and options at 22 characters instead.
- `print-fonts.ts` — the one font setup for labels, sticker designs and
  receipts. Registers the bundled fonts in `src/assets/fonts/` explicitly
  (Vercel has no usable system fonts) and builds the fallback stack
  (`printFont`), so Chinese, Tamil, Thai, Arabic, Korean and emoji print.
  `printable(text)` replaces characters none of them has with `?` instead of
  an empty box; `warnUnprintable` logs their code points, never the text.
- `text-fit.ts` — wraps, shrinks and truncates text into a box
  (`fitText`, `wrapText`, `ellipsize`) without cutting a grapheme in half.
- `connectors/` — the driver layer: `types.ts` holds the three driver
  interfaces (one per connector), `registry.ts` maps a driver id to its
  metadata. See its own README.
- `replace-printer.ts` — `unpairPrinter` (unregister, delete, `printer_removed`
  audit; used by removal and every replacement), the vendor-scoped
  `readBoothPrinter`, `serialHeld` and `catalogAllowed`. Server only and not a "use server"
  module, so it is not a callable endpoint. `printer-replace-copy.ts` holds the
  refusal text, apart so client code can import it.
- `printers.ts` — `getPrinterByLocation`/`getPrinterByTokenHash`/
  `touchPrinterSeen`/`printerState`: reads of the `printers` table plus the
  one health signal every connector shares (`last_seen_at`, online inside
  150s, or 5 minutes for the `virtual` catalog entry via `printerState`'s
  optional `catalogId` argument, written at most once per 20s so a printer polling every few seconds
  does not write a row per request). `getPrinterByTokenHash` returns null only
  for an unknown token and throws when the read fails. New rows get `display_name` from
  `catalogName(entry)`; existing rows keep their stored name.
- `job-dispatch.ts` — `claimJob`/`sweepLocation`/`dispatchJob`: the job
  lifecycle beyond creation. `claimJob` wraps the `claim_job` SQL function,
  the only path from `queued` to `sent`. `sweepLocation` is the lazy,
  idempotent pass run at the start of every pull and status read instead of a
  cron: it expires unclaimed jobs and settles unconfirmed sends. The maker is
  asked about the 10 longest-waiting sent jobs, and one it was not asked about
  is failed only after an hour. For a `vendor_cloud` booth with queued jobs the
  sweep then drains the queue after the response: one send at a time, oldest
  first (`compareQueueOrder`), until nothing is queued. A job `sent` within the
  last 40 s (a full split receipt's requests, plus a margin) with no
  `driver_ref` means another drain is sending, so this one leaves. Two drains
  that claim at once are settled by claim time (`sent_at`, then id): the later
  one gives its job back, even if that job is earlier in the queue. A drain
  that cannot read what is in flight after claiming gives
  the job back and stops. A claim error also stops the drain, as do 3
  consecutive maker failures, 5 claims in a row lost to another drain, or 120 s
  (the entry points that sweep export
  `maxDuration = 300`; `dashboard/layout.tsx` does it for every dashboard page
  and server action). Nothing schedules a restart: a drain that stops early is
  resumed only by the next sweep, dispatch or poll of that booth, and a label
  expires 30 minutes after it was queued or requeued. A late "printed" after
  "failed" reuses that attempt's `attempt_at`, which QKit accepts; it refuses
  the reverse. `dispatchJob`/`dispatchJobs` sweep the jobs' `vendor_cloud`
  booths and are no-ops for the pull connectors, which wait for the device to
  ask. `sweepUnroutedJobs(vendorId)`
  fails queued jobs with no booth once they pass `JOB_EXPIRY_MS` (reason
  `unrouted`, kit callback fired through the normal status path); it never
  throws and runs from job creation, the Overview's unrouted count and the
  History page. `sweepVendorJobs` adds `sweepLocation` for each active booth.
- `operator-alert.ts` — `alertOperatorOfPrintFailure(vendorId, reason)`:
  sends the founder a Telegram alert through merqo's
  `POST /api/merqo/notify-founder` (bearer `MERQO_CUSTOMER_SECRET`, 3 s
  timeout) with only the kit, vendor id, failed-job count of the last 15
  minutes and reason. `updatePrintJobStatus` runs it after the response for
  failures other than cancelled, test and bench jobs. At most 1 per vendor per
  15 minutes and 10 overall per 10 minutes (`rateLimitStrict`, so a limiter
  error sends nothing); unset secret logs and skips. The first message of a
  burst often says 1.
- `after-response.ts` — `runAfterResponse(label, task)`: runs work through
  Next's `after()` so a serverless host does not freeze it once the response
  is sent; outside a request scope the task starts straight away. Every
  callback and dispatch that the response does not wait for goes through it.
- `queue-order.ts` — `compareQueueOrder`: the order `claim_job` hands jobs out
  in (requeued or created time, creation time, label number, id), comparing
  timestamps as text to keep microseconds.
- `brand-icon.tsx` — `brandIcon(size)` + `BRAND_INK`/`BRAND_PAPER`/`BRAND_MAGENTA`: the
  PrintKit "P" mark (paper letter on ink, magenta dot) as a `ReactElement` for
  `ImageResponse`-generated icons (favicon, apple-touch). Hex literals, not
  theme tokens, since `ImageResponse` needs concrete CSS colors; its test
  checks they equal the light-theme tokens in `globals.css`.
- `env.ts` — `publicEnv`: required-env-var accessors that throw at import
  time if unset, instead of silently reading `undefined`.
- `location-printer-summaries.ts` — reads active locations and batches minimal printer summaries, scoped by vendor and location IDs, for overview and printers pages.
- `bluetooth-support.ts`: `getBluetoothSupport(nav, ua)`: `supported`, `ios` (iPhone, iPad including the Mac-UA iPad, Chrome for iOS), `unsupported-browser` or `insecure-context`, for the Bridge page.
- `kit-status.ts` - `readOrderStatuses(sourceKit, vendorId, sourceRefs)`: sweeps the vendor's jobs, then answers each order as `queued`, `printed`, `failed` or `unknown` with the callback's `attempt_at`; batch before single job before receipt pair. Null on any read error.
- `rate-limit.ts`: `clientIp(headers)` picks `x-vercel-forwarded-for`, then `x-real-ip`, then the LAST `x-forwarded-for` hop (the first is client-spoofable) and returns null when none is set. `rateLimit(supabase, key, limit, windowSeconds)` runs the `check_rate_limit` RPC and fails open; `rateLimitStrict` is the same but fails closed (used for pairing). `tooManyRequests()` builds the 429 with `Retry-After: 60`; `throttleAuthFailure` counts only failed authentication per IP (`cloudprnt-fail`/`feie-fail`, 30 per minute) and fails open. `enforceIpLimit` (pre-auth, `kit-ip`/`agent-ip` buckets, skipped when no IP) and `enforceKitLimit` (post-auth, `kit:<slug>`) and `enforceKitStatusLimit` (status polls, `kit-status:<slug>`, same size) wrap it for routes. Limits per 60 seconds: pairing 10 per IP (shared `pair:noip` bucket when no IP), CloudPRNT 120 per token, kit routes 300 per IP and 600 per kit, agent routes 240 per IP.

## Connectivity

Consumed throughout `src/app/` (route handlers, Server Actions, dashboard
pages) and `src/components/`. `supabase/` is the one subfolder with its own
concern — see its README.

## Parent

[PrintKit](../../README.md)

Device result callers supply atomic location/state/attempt predicates to
updatePrintJobStatus. A rejected predicate or database error returns ok:false
and never sends a terminal kit callback. A successful move to `failed` also
records a `print_failed` ops event.

`bounded-body.ts` caps streamed request bytes before parsing. `bounded-json.ts` parses bounded JSON and form bodies, rejecting malformed Content-Length and JSON UTF-8 while cancelling oversized input. Public pairing and Feie callbacks use 16 KiB; authenticated CloudPRNT polling uses 64 KiB.

`nonce-routes.ts` holds the route prefixes that render per request and so carry a CSP nonce (the CSP itself, `themeProps` and `safeRedirectPath` come from `@merqo/ui`); `columns.ts` lists the columns each table read selects.

`label-batch.ts` validates bounded label batches; `print-jobs.ts` creates and reconciles their individual jobs. Batch callbacks report the aggregate order status. Every failing return of the batch create (and an incomplete receipt pair) logs one `create_label_batch failed` / `insertReceiptPair result incomplete` line with the database error code, message, details and hint, never the payload or vendor id.

The B1 calibration sample uses the shared label renderer at 40 mm across by 60 mm along the feed; it is independent of saved order labels.

`sticker-template.ts` defines a versioned, validated sticker geometry model. The template's optional `logo` element holds only a path inside the private `sticker-logos` bucket (`<vendor_id>/<booth_id>/<uuid>.png|jpg`), never a URL; `sticker-logos.ts` downloads them with the service role and `sticker-logo-bitmap.ts` decodes, fits (contain) and 4x4 ordered-dithers each into its box; a logo that is missing or undecodable is logged and skipped. `render-sticker-template.ts` renders it in two modes: `reject` (designer preview) reports `text_overflow` per field, and `fit` (live orders) wraps, shrinks to a floor of 60% of the design size (never below `MIN_FONT_MM`, 1 mm, the same floor the schema and designer use), then truncates the last line with an ellipsis on a grapheme boundary, so text never fails a job.

The template text elements also carry optional `italic`, `underline`, `color` and `fill` fields (any #rrggbb, or the legacy "black"/"white"/"none"; `sticker-color.ts` reduces them by luminance because output is thresholded to 1 bit: dark text black, light text white, dark fill a black block, light fill nothing); `render-sticker-template.ts` draws the fill block first (even for empty text), then the text with a synthetic italic shear and an underline clamped inside its line, and older templates without them render unchanged.

`render-sticker-label.ts` renders a job from the `_printkit_sticker_template` snapshot that `create_label_batch` froze onto the job payload, in `fit` mode. `render-job.ts` uses it first for every raster path (cloud-poll PNG, bridge and bridge-agent label routes) and falls back to the default `label-layout.ts` label when there is no snapshot or it fails to validate or render. The designed PNG has the printer's configured label size: a design of another size is scaled to fit (contain) and centered. A `booth_name` line falls back to the location name when the order carries none, else stays empty. The `vendor_cloud` (Feie) path builds markup from `label-layout.ts` and never uses saved designs, because its label API takes markup rather than a verified raster.

`sticker-logo-cleanup.ts` is the pure logic behind `scripts/cleanup-sticker-logos.mjs`: it collects every logo path used by any saved template version or print job snapshot, lists the `sticker-logos` bucket (vendor and booth folders, paginated), and marks an object orphaned only when it is unreferenced and older than the grace period. A template or snapshot it cannot parse throws, so the run aborts before any deletion. It has no `@/` imports because plain node loads it.

- `upgrade-url.ts` - `merqoUpgradeUrl()`, built on the shared `merqoBaseUrl()` from `@merqo/ui/kit-api` (`MERQO_BASE_URL`, default `https://www.merqo.io`): (`<base>/dashboard`, where the kit cards hold the Upgrade button).
- `labels-upgrade.ts` - client-safe `LABELS_UPGRADE_LINK_TEXT`, the phrase `LABELS_UPGRADE_MESSAGE` is built from and the dashboard turns into a link. `legal-gate.ts` imports `merqoBaseUrl` from `@merqo/ui/kit-api`.

`utils.ts` is gone: `cn` moved to `@merqo/ui/primitives` and `formatDateTime` to `@merqo/ui`.

## Wrappers over @merqo/ui

`supabase/client.ts`, `supabase/server.ts`, `supabase/middleware.ts`, `rate-limit.ts`, `kit-auth.ts`, `kit-callback.ts` and `legal-gate.ts` are thin adapters: the logic lives in `@merqo/ui` and the file supplies PrintKit's schema, tables, env and call shape. They are listed in `allow` for `merqoNoLocalCopies` in `eslint.config.mjs` so importers keep one local call shape.

`nav-user.ts` resolves the signed-in visitor for the public pages: `getNavUser()` reads the auth user with the server client, takes the name from the merqo vendor profile's `stall_name` (falling back to the auth user's own name if that read fails) through `@merqo/ui`'s `toNavUser`, and returns `null` when signed out. `account-menu-wiring.ts` holds the Get help and Feedback adapters used by the dashboard nav; they throw the action's error so the shared forms can show it.

## Module-private constants

Limits and windows that nothing outside their module reads (`KIT_LIMIT`, `STUCK_AFTER_MS`, `HEALTH_ONLINE_MS`, `SEEN_WRITE_THROTTLE_MS`, `MAX_BATCH_LABELS`, `MAX_LOGOS`, `AUTH_NEXT_MAX_AGE`) are not exported, so `knip` flags any that gain an unused export again. `job-expiry.ts` is the one source for `JOB_EXPIRY_MS` and `CONFIRM_TIMEOUT_MS`; `job-dispatch.ts` imports them rather than re-exporting. `render-job.test.ts` covers the saved-design path, the default-layout fallback and the booth-name lookup.

- `sticker-design-status.ts` — `hasStickerDesign(supabase, vendorId)`: whether the vendor has an active label design; drives the Overview "Design your label" card and treats a read error as designed.

- `mm.ts` — `mmToPx`, pure so client code can share it (`label-raster.ts` re-exports it).
- `print-legibility.ts` — `needsBoldFace`/`MIN_REGULAR_PRINT_PX`: the renderer and the designer canvas use the bold face for a field whose printed size (design px times contain-scale) is under the threshold, since regular strokes break up after 1-bit thresholding. The renderer falls back to the element's own face if the bold face would newly overflow in reject mode.
- `sticker-start.ts` — `startTemplateFor(printer?)`: the layout a booth with no saved design starts from (`landscape50x30StickerTemplate` in `sticker-template.ts` for 50x30, `fitTemplateToSize` of the default otherwise). Both carry the default label's arrangement, queue line included, and pass the designer's save check as they stand.
- `sticker-fit.ts` — `fitTemplateToSize`: rescales a sticker template to a new width and length (positions and boxes by the printable-area ratios, text by the smaller ratio, logos keep their aspect), rounded to 0.1 mm and checked against the margins exactly (no float tolerance), so the result still passes `stickerTemplateSchema`. `fitElementsToSize` (tested in `sticker-fit-elements.test.ts`) is the designer's auto-fit on resize: it slides any element that sticks out of the printable area back inside, shrinks only an element bigger than the area (text font capped to its box height), and leaves elements already inside untouched.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

printer-info-copy.ts calls a Bluetooth printer's extra requirement a "second device" everywhere, in the badge title and in PRINTER_CHOICE_ADVICE.

`label-layout.ts` adds a "Queue #n" line from `payload.queue_position` (read by `payloadPositiveInt` in `print-job-payload.ts`) between the ticket number and the name; absent or invalid values add nothing. Saved designs without a queue field get one through `withQueueFallback` (`render-sticker-label.ts`). Covered by `label-layout-queue.test.ts` and `queue-fallback.test.ts`.

Sticker templates also accept a custom `text` element (fixed vendor text, 1-80 characters, at most 5 per sticker) that renders with the same font, wrapping, alignment and auto-fit as field text. Elements are drawn in array order, so array order is z-order (later on top). Every element takes optional `hidden` (not drawn in preview or print, and it frees the queue-number slot) and `locked` (editor-only; a locked element is still printed) flags.

In the designer check (`reject` mode), `item_options` with several lines passes when its box holds one line at the design size; the text is then shrunk or cut as on a real order. A box too short for one line is still rejected.
