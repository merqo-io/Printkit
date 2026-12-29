# Bridge Device Integration

Hooks and components for the bridge device's dashboard, managing real-time job delivery and status synchronization.

The Bridge-mode runtime: Web Bluetooth pairing to a NIIMBOT B1, automatic
printing of any job the Realtime feed delivers, test print, print-failure
UX. This is the only part of PrintKit that ever touches
`navigator.bluetooth`/`navigator.wakeLock`.

## Contents

- **`page.tsx`** — Server component: calls `getVendorSession`, server-fetches the vendor's `listActiveLocations`, and resolves which `BridgePanel` to render — a `?booth=<id>` search param (matched against a location's `source_ref`, e.g. QKit's own booth id — deep-linked from QKit's booth settings "Choose the printer for this booth" link) skips straight to that location's panel; otherwise auto-selects when there's exactly one location, shows the shared setup-steps empty state when there are none, and renders `BridgeLocationGate` to let the vendor pick when there are 2+.
- **`bridge-context.ts`** — the context's types, its inert default and `useBridge` (re-exported by the provider).
- **`bridge-jobs.ts`** — claiming with a confirmed session, and drawing and printing one claimed job.
- **`bridge-messages.ts`** — refusal and registration messages shared by the actions and the provider.
- **`bridge-notice.tsx`** — `BridgeNotice`: the paused (with Resume), signed-out and cannot-reach-PrintKit messages, shown wherever the connection state is shown. Only the header's copy is a live region, and Resume moves focus to a control that stays.
- **`bridge-refusal.tsx`** — `BridgeRefusal`: why the tab let a booth go, with a link to printer setup when its printer is gone and a Dismiss button. It offers no connect button. `useRefusalRecheck` makes a booth's controls, when they open onto an earlier refusal, ask the server again; it lifts once the printer is back.
- **`bridge-provider.tsx` safeguards** — realtime events and heartbeats only say "look for work": the tab claims without a job id, so the queue prints oldest first, and keeps claiming until it is empty (a trigger arriving mid-drain earns one more look; a failed claim waits for the next trigger). Each label is its own queued task, so a test print goes between two of them, and a disconnect starts a fresh queue so the next connection never waits on the old one. A failed label pauses all claiming until Resume or a reconnect, and the pause message says whether the printer, the download or the drawing failed; saving a result is retried twice and never pauses. A refused claim or heartbeat lets the booth go (a failed lookup does not), and the heartbeat notices this even while paused. Reconnect and retry never register a printer (`ensureBridgePrinter` with `createIfMissing: false`); only Connect printer or a dry-run start can. A job claimed but not yet printing when the connection goes is reported failed. `forget(locationId)` disconnects at once when this tab removes the printer, and clears that booth's refusal. `/api/bridge/session` is checked before each heartbeat, claim and result save, and these wait unless it confirms the session, so a signed-out tab is not redirected away; three missed heartbeats in a row read as unreachable.
- **`use-print-drain.ts`** — the trigger that claims, prints and reports until the queue is empty. Covered by `bridge-provider.dom.test.tsx`.
- **`use-bridge-safe-refresh.ts`** — `useBridgeSafeRefresh`: the one rule for refreshing a page under the dashboard layout. A connected tab (paused included) refreshes only when `checkSession({ gate: true })` answers ok; used by `AutoRefresh` and the designer's `useOfflineRecheck`.
- **`bridge-helpers.ts`** — the remembered booth in `localStorage`, the session check and the retrying `saveResult`.
- **`use-bridge-heartbeat.ts`** — the 60-second heartbeat, which turns its answers into the signed-out, unreachable or refused state. While paused the beat still runs (so the booth is swept) but reports the printer as not paired, so the booth stops reading as online; Resume beats at once. Paired is read after the session probe, so a pause during a slow one is still reported. The provider also probes the session before `ensureBridgePrinter` (signed out shows the signed-out message) and before `logBridgeEvent`, without delaying connect or disconnect.
- **`bridge-location-gate.tsx`** — Client component holding the picked-location state between `page.tsx`'s server-fetched location list and `BridgePanel`: renders `LocationPicker` until a booth is chosen, then renders `BridgePanel` with the resolved `locationId`.
- **`location-picker.tsx`** — Presentational `LocationPicker({locations, onSelect})`: one button per active location, calling `onSelect(id)` on click.
- **`page.tsx` layout** — `PageHeader` ("Connect a Bluetooth printer", back to Printers) over a `Panel` holding the body.
- **`bridge-provider.tsx`** � `BridgeProvider` (mounted in `dashboard/layout.tsx`, given `vendorId`) and the `useBridge()` hook. It owns the Bridge-mode state machine so navigating between dashboard pages never drops the connection: Web Bluetooth connect (`connectPrinter`/`disconnectPrinter`; a tap on Connect printer calls `requestDevice` directly, then `ensureBridgePrinter` registers the booth's `niimbot-b1` row and logs `admin_audit` `printer_paired`; Disconnect logs `bridge_disconnected`), auto-print on job delivery, the 60-second heartbeat, `onPrinterDisconnect` handling and the wake lock. Connecting stops before claiming jobs if a different printer is configured, and Bluetooth heartbeats cannot mark that other printer online. The bridge draws nothing itself: a realtime event is only a hint, so each job is first claimed through `claimBridgeJob` (which is what stops two bridges printing the same label), then its PNG is downloaded from `/api/bridge/jobs/[id]/label` and printed, then the outcome is reported with the claim's `sentAt`. Prints are chained through a ref-held promise queue so two jobs queued close together can't run overlapping Bluetooth sequences. Connecting also claims any job that arrived while no printer was connected and has not expired. `bridgeHeartbeat` is the health signal; it says whether a printer is connected, and one is sent straight after connecting. If the printer drops by itself, the provider forgets the client, state becomes `lost`, and later heartbeats stop marking the printer seen, so the booth goes offline on the dashboard instead of claiming a printer that is not there. Test print asks the server for a sample label at the booth's own size; only one runs at a time and a dropped printer clears that state. One booth per tab: while one is connecting or connected, `connect` for another is refused and the controls are disabled. The last connected booth is remembered in `localStorage` (`printkit:bridge-last-booth`, cleared on Disconnect) so after a reload the header can offer "Reconnect printer"; browsers require a tap to reopen Bluetooth, so there is no silent reconnect. Outside a provider `useBridge()` returns an inert value.
- **`bridge-connect.tsx`** � `BridgeConnect({locationId, label, size, inRow})`: the one control. "Connect printer" -> "Connecting�" -> "Connected" with a "Disconnect" button; "Try again" after a failed connect and "Reconnect" after a drop, both with `FormError`. On a device that cannot run Web Bluetooth it shows only the shared `Alert` and no button: iPhone and iPad (every iOS browser) get "Bluetooth printing does not work on iPhone or iPad" with the browsers that do work (Chrome on an Android phone, or Chrome or Edge on a computer); browsers without `navigator.bluetooth` are told to use Chrome or Edge; a non-https page is told to switch to https (`getBluetoothSupport` in `src/lib/bluetooth-support.ts`, run after hydration). With `inRow` (Printers card) the error message takes a full-width line inside the caller's flex row. Used by `BridgePanel` and inline on the Printers page.
- **`bridge-panel.tsx`** � `BridgePanel({locationId, label})` for this page: `BridgeConnect` plus, while this booth is connected, Print test and the 40 � 60 mm calibration sample (preview link and a button that prints one sample only after an explicit click).
- **`bridge-header-status.tsx`** � Status strip rendered under the dashboard nav: "Printer connected: <booth>", "Printer disconnected" with Reconnect, and after a reload "Reconnect printer" for the remembered booth. Hidden when no printer was ever connected.
- **`use-job-delivery.ts`** — Subscribes to Supabase Realtime `postgres_changes` on the `print_jobs` table, filtered to a single location. Fires a callback with the job's `id`, `payload`, and `job_type` (defaults to `'label'` if a row somehow lacks one) when a new row arrives with status `queued`, enabling the bridge device to receive print jobs (and their customer/order data) from the calling kit's order system. Re-subscribes on `visibilitychange` since Realtime silently drops a backgrounded tab's connection.
- **`use-wake-lock.ts`** — Owns the Screen Wake Lock: acquired while a printer is connected, re-acquired on `visibilitychange` since a wake lock auto-releases on tab-hide. A sleeping screen takes Bluetooth and the realtime connection with it, which is this transport's documented failure mode. It does not override Battery Saver, so the setup guide tells vendors to turn that off.
- **Leave guard** � The provider adds a `beforeunload` prompt only while a printer is connected, because a reload or closed tab drops the Bluetooth connection and orders stop printing. In-app navigation keeps the connection, so links are not intercepted. The browser back button within the app is likewise harmless. Its test waits for the listener, which an effect attaches after the connected status shows.
- **`actions.ts`** — `reportPrintResult`: confirms the job belongs to the calling vendor (same ownership check as `history/actions.ts`'s `reprintJob`) before delegating to `updatePrintJobStatus` (a reported failure is always written as `driver_error`, never a null reason), letting the client-side `BridgePanel` report a print attempt's outcome without importing service-role code directly or being able to flip another vendor's job. `logBridgeEvent(action)`: writes an `admin_audit` row (no detail) for bridge-side events (printer paired, bridge disconnected) that aren't a `print_jobs` write, limited to 30 a minute per user. `claimBridgeJob(locationId, jobId?)`: re-derives that the booth belongs to the caller, then claims through `claim_job` — with no `jobId` it claims whatever is waiting, which is how pairing picks up a job queued while the bridge was off. `bridgeHeartbeat(locationId, printerPaired)`: sweeps the booth, and stamps the printer's `last_seen_at` only when a printer is paired. `ensureBridgePrinter(locationId)`: creates the booth's Bluetooth printer row once, so it carries the same connector, driver and health signal as every other printer. All five actions check sign-in only (`getSignedInSession`): they never redirect and have no terms check, and a signed-out or unreachable auth server answers with each action's ordinary failure value (`unavailable` for claim and heartbeat, never `refused` or `empty`).

## Which devices can run this

Any browser with Web Bluetooth, which in practice means Chrome on Android,
Windows or macOS. Verified 2026-09-22 on a NIIMBOT B1 from Chrome on
Windows. An iPad or iPhone cannot connect a Bluetooth printer at all: Apple allows no
Web Bluetooth, WebUSB or Web Serial in any iOS browser, and a cable does
not change that. That limit is the reason the other two connectors exist.

## Known printer quirk

A real NIIMBOT B1 prints the label and then stays silent instead of
acknowledging it, so `printLabel` (`@/lib/niimbot-print`) accepts an
acknowledgement timeout that arrives after the page was sent. Anything
else still fails the job, and the vendor can reprint from History.

## Parent

See [../README.md](../README.md).

Claiming returns the job ID and its `sentAt` timestamp. The browser carries
that timestamp through printing and echoes it when reporting the result.
Ownership and the incoming attempt are checked before settlement and again
in the conditional UPDATE, so a delayed report cannot settle a later reclaim
of the same job. Same-attempt identical retries succeed without another
callback. Refresh already-open bridges after this protocol deployment.

The page's tab title is "Connect a Bluetooth printer", matching its heading. There is no on/off switch: the single Connect printer / Disconnect button is the toggle.

A separate 40 by 60 mm calibration preview can be opened without printing; its button prints one sample only after an explicit click.

The page header (the shared `@merqo/ui` `PageHeader`) links back to Printers; it has no eyebrow, since the back link already says "Printers".

The bridge panel and location picker take `Button`, `Select`, `Badge` and `cn` from `@merqo/ui/primitives`.

`ActionResult` comes from `@merqo/ui/kit-api`.

`loading.tsx` is the route's skeleton, built from the shared `Skeleton` and `ListSkeleton`, using the page's `PageContainer` width `form` so the layout does not jump when data arrives; the shared skeleton pulses only when motion is allowed.

The sample-label text in `bridge-panel.tsx` uses a real multiplication sign ("40 × 60 mm"); `src/lib/source-encoding.test.ts` fails on any U+FFFD in `src` so a mis-saved file cannot ship it.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

The empty state reads "No booths are ready to print yet." and, under step 1, "Signed in as <email>. Use the same account in QKit." when the email is known, because booth lists are per account.

`/dashboard/bridge?dryrun=1` is a non-production check, not part of the vendor UI, and `page.tsx` ignores it when `VERCEL_ENV` is `production` because it marks real orders printed and notifies the kit. "Start dry run" asks for confirmation, then claims jobs and fetches their label exactly as normal but never calls Bluetooth, shows the rendered labels on the page (latest 5, `bridge-panel.tsx` `DryRunPanel`) and reports each job `printed` so the batch completes and the kit callback fires. It needs no printer or Bluetooth support. `bridge-dryrun.dom.test.tsx` and `page.dom.test.tsx` (production gate) cover it.

The page and its `loading.tsx` wrap in `PageContainer` at width `form` from `@merqo/ui`; do not add a `max-w-*` class here (`../page-width.test.ts` guards it).

## Replacing a printer

`connect`, `connectDryRun` and `BridgeConnect` (`replacing`) carry the id of
the printer the vendor confirmed replacing. `ensureBridgePrinter` replaces it
only then, after the device is connected, and never on a reconnect, a retry or
a refusal recheck (`createIfMissing: false`).
