# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- `GET /api/health` answers 200 with `status` and `timestamp`, without sign-in, for uptime checks.
- `pnpm test:chain` runs one print end to end on a local Supabase: intake, claim, label image, result and kit callback (`chain/README.md`).
- History can be searched by customer name or order number, together with the All / Failed / Needs a booth filter. Labels older than 90 days can't be found this way, because those details are deleted.
- "Reprint all failed" on History's Failed filter puts the last 24 hours of failed labels back in the queue in their original order, 100 at a time.
- The staff Overview shows vendor totals by plan, how many need attention or are stuck, recent activity, and the vendors behind failed, stuck and unrouted print jobs. The staff vendor list says why a vendor needs a look.
- The staff Support page shows each print job's order number on its row and in the Reprint and Cancel dialogs.

### Fixed

- The History page no longer jumps up when it finishes loading.
- A vendor with no booth or no printer set up now shows under "Needs attention" on the staff Overview and on that vendor's page, instead of "Nothing needs attention."
- A long receipt on a Feie printer now prints as up to 5 numbered parts instead of silently dropping items, the total and the note. A receipt too long for 5 parts fails without printing.
- Saving a label design no longer changes the label size of a Feie printer, which does not print designs.
- A label cancelled by staff no longer tells the vendor that they cancelled it.
- "Cancel all queued" on the history page no longer cancels the staff bench prints of a vendor who is also staff.
- Receipts with long names or with Tamil, Thai, Arabic or emoji text now wrap onto more lines at full size, without splitting characters or shrinking to unreadable print.
- Resizing a label design to some sizes no longer leaves a box just past the margin, which could silently replace a booth's starting layout with the default.

### Changed

- The staff portal uses the full width of a wide screen on every tab, and Overview, the vendor list and the vendor page follow the shared admin layout from `@merqo/ui`.
- Moved @merqo/ui from v0.85.1 to v0.86.0 (1c8240b), which carries the shared admin layout and its Overview template.
- The default label (no saved design) now uses a left-aligned cup-sticker layout: the queue number and unit position on the first row, then the drink and its options, with the order number and customer name at the bottom. A new design in the label designer, including on 50 x 30 mm printers, starts from the same arrangement with a queue number field. Saved designs are unchanged.
- Change printer no longer removes the booth's printer first. It opens the picker, and the current printer keeps working until you confirm Replace printer while setting up the new one.
- The staff portal's actions, audit writes and Activity page now use the shared admin standard from `@merqo/ui`. Each staff action writes a "started" row before it changes anything, stops if that fails, then writes "completed" or "failed". The Activity page filters by action from a list, names who acted by email ("System" for device events) and shows only known details.

### Added

- History has a "Failed" filter for labels that did not print, and the Overview says how many did not print in the last 24 hours, with a button that opens the filtered list.
- Staff can reprint a failed print job or cancel a waiting one for a vendor from the Support page, one at a time, with a reason recorded in the activity log.
- A read-only Support page in the staff portal (`/admin/support`): every vendor's failed, stuck and unrouted print jobs and offline printers, narrowable to one vendor. The Overview figures and the vendor page's attention items link to it.
- Staff can send a test label or test receipt to their own bench booths on the admin Virtual printer page, with no paid plan. Bench prints never appear in vendor history, hub figures, failure logs or kit callbacks.
- When a vendor's print job fails, the founder gets a Telegram alert through merqo, at most one per vendor every 15 minutes. It carries only the vendor id, a failed-job count and the reason.
- Calling kits can ask for the print status of up to 20 orders at once (`POST /api/v1/print-jobs/status`), so an order whose status callback was lost can still be updated.
- A read-only Vendors section in the staff portal: a list at `/admin/vendors`, most urgent first, with search and a status filter, and a page per vendor with plan, booths, printers, recent jobs and activity. The Activity log can be narrowed to one vendor, and the portal header links to the hub and shows who is signed in.
- Kits can reprint only the failed labels of an order (`POST /api/v1/print-jobs/requeue`); labels that printed or are still waiting are left alone.
- Overview, Printers, Choose a printer and Set up a printer now say up front when your account has no paid plan or active event pass, so labels will not print, with a link to upgrade. Printer setup stays open.
- Festive decorations on the vendor dashboard and the sign-in page during the Chinese New Year, Hari Raya Puasa, National Day, Deepavali and Christmas runs (Singapore dates): a strip under the nav, an ornament beside the wordmark and a pattern in the empty space below the content. The account menu has a per-device Subtle, Colour or Off choice while a run is on. Nothing shows outside a run, on the label designer, on admin pages or in print.
- The merqo dashboard can show a vendor's own PrintKit numbers: labels printed and failed print jobs in the last 7 days, and printers set up (`GET /api/merqo/vendor-metrics`).
- A staff-only portal at `/admin`: Overview (what needs attention, then key numbers) and a read-only Activity log with action and date filters. Only admins with a second factor get in (set up at `/mfa`); everyone else gets a 404.
- The staff virtual printer can also run on booths of showcase accounts, such as a demo vendor, listed by hand in the database (migration `0024`).
- Bench booths at `/admin/bench`: admins create, rename and delete test booths of their own, each change recorded in the Activity log. They are left out of vendor booth lists, the Overview figures and the data sent to merqo.

### Fixed

- Waiting for a printer to connect in setup no longer drops this tab's Bluetooth printer when the session has ended or the terms need accepting.
- Printer setup no longer claims a printer is set up or connected when it is not: an address that was never used says "Not connected yet", a new address waits for its own first check-in, a long wait or a lost connection says what to check, and 4G printer setup no longer waits for a connection it cannot report, shows why Feie failed and does not leave the printer on the booth.
- The default label (no saved design, or a design that cannot print) no longer clips text: the order number, names, items and options now wrap and shrink to fit the label, small text stays readable, and options are no longer cut at 22 characters when there is room.
- Tamil, Thai, Arabic, Korean and emoji now print on labels and receipts instead of empty boxes. A character no bundled font has prints as `?`, in the designer preview too.
- Setup, History, Bluetooth and guide wording now matches the buttons vendors actually have: failed labels say to press Reprint (test prints say to send another test), an unconfirmed label is no longer blamed on the paper, and the printer picker shows only filters that apply to the printers listed.
- Bluetooth printing from the browser now prints the queue oldest first and no longer stops after 10 labels.
- A brief network drop while downloading a label is retried instead of failing the label, and the pause message no longer blames the printer for a download or drawing problem.
- Labels and callbacks are no longer lost when the server freezes after a response, and kit callbacks are retried.
- Batches, receipts and rerouted orders print in label order, and the API answers without waiting for the printer maker.
- 4G printers get one job at a time, oldest first, and waiting jobs whose send was lost are sent again; a slow printer's late "printed" report now corrects a timed-out job.
- Replacing a Star CloudPRNT printer works after making a new address.
- History now refreshes on its own (every 15 seconds while a label is waiting or sent, otherwise every minute), and Overview marks timed-out labels as failed before showing them instead of leaving them queued.
- A tab holding a Bluetooth printer is no longer redirected away (and disconnected) by its own background requests, or by the label designer's offline check, when you are signed out or new terms are waiting.
- Connecting a Bluetooth printer while signed out now says so instead of leaving the page.
- A paused Bluetooth printer now shows as offline instead of online until you press Resume, and the pause message says waiting labels are kept for 30 minutes.
- The Bluetooth activity log accepts no extra data and at most 30 entries a minute per account.
- A tab connected to a Bluetooth printer refreshes Overview, History and Printers only while it is confirmed signed in, so an ended session no longer sends it to the sign-in page and drops the printer.
- Label design: you are asked before unsaved changes are lost by switching booth, following a link, reloading or closing the tab. The browser's Back button does not ask.
- Label design: a logo restored with Undo can be saved, and edits made while a logo uploads are no longer reverted.
- Label design: new boxes, and an options box with room for one line, can now be saved.
- Label previews and test labels now show the queue line that real orders print.
- Saving a label design now ships the label fonts with the dashboard routes.
- Bluetooth bridge: after a label fails to download or print, the tab claims nothing more until the vendor presses Resume (or reconnects), so waiting labels stay queued instead of failing one after another. Saving a print result is retried twice before the "could not be saved" message.
- Bluetooth bridge: a tab disconnects and says so when its booth's printer is removed or changed, including while paused and at once when that is done in the same tab. It offers printer setup, and no reconnect can register the removed printer again. A booth owned by another account is reported as such. Either message can be dismissed, and it clears by itself once the booth is opened again with its printer set up. A failed lookup does not disconnect.
- Bluetooth bridge: a signed-out tab now asks the vendor to sign in again, and after three missed heartbeats it says PrintKit cannot be reached. Both clear on the next heartbeat that succeeds. While the session is not confirmed the tab calls no heartbeat, claim or result action, so it is not navigated away from its Bluetooth connection. New `GET /api/bridge/session` answers which of the two it is.
- Bluetooth bridge: a refused booth registration shows its real reason instead of "Could not pair with the printer".
- Bluetooth bridge: a job claimed just before the tab disconnected, and never printed, is reported failed instead of waiting in `sent` for the timeout.
- The offline advice for a Bluetooth printer no longer says "from this page" on Overview, which has no connect control.
- The Bluetooth test label now uses the booth's active saved design, as real orders do.
- Raspberry Pi agent: after a failed print (out of labels, lid open) it stops claiming for 30 seconds, doubling to 5 minutes, then tries one job again, so a queue is no longer failed label after label. Pi owners get it by pulling and running `sudo ./install.sh` again.
- Raspberry Pi agent: it now connects to the printer before asking for a job, so a printer that is off no longer claims and fails every label or shows as online.
- Raspberry Pi agent: the label download and the result report are retried, so one network fault no longer fails a job or leads to a duplicate reprint. A report that never gets through is logged and never turned into "failed".
- A database error while checking a device token, or while reading a job for the Pi agent, now answers 503 (also on the CloudPRNT route) instead of 401 or 404. The agent treats 401 as unpaired only after at least five in a row over two minutes, then exits with code 78, which systemd does not restart.
- Raspberry Pi agent: stopping or restarting the service now lets the job in hand print and report before exiting, so a restart no longer leads to a duplicate reprint. The result report is retried until past PrintKit's 120 second window.
- CloudPRNT: a database error while reading or claiming a job now answers 503 instead of 404, so a printer does not drop its confirmation of a printed label.
- Updating the Raspberry Pi agent: `install.sh` now restarts a running service, and `pair` and `use` say that a running service needs a restart. Pi owners get these fixes by pulling and running `sudo ./install.sh` again.
- The labels of one order now keep their order in the queue: the batch's job list and a bridge agent pulling its next job follow label order, including after a full requeue. CloudPRNT and Feie dispatch are not covered for a requeued or pushed batch (migration `0021`).
- A vendor account with audit-log rows can now be deleted; the audit rows stay unchanged (migration `0022`).

### Changed

- Bumped @merqo/ui to 0.84.0: the festive components, plus the shared fixes from 0.82.0 and 0.83.0 (audit log columns line up with their values, the admin tab strip shows that more tabs are off-screen).
- A signed-in vendor is no longer sent to accept the terms again when merqo gives no answer and their cached acceptance is under 24 hours old (from @merqo/ui 0.84.0).
- The virtual printer moved to the staff portal at `/admin/virtual-printer`, for booths on the admin's own account, and each start is recorded in the Activity log. Vendor pages, the printer picker and the setup steps no longer mention it in any environment; a booth using it shows as a normal printer named "Label printer". The old `/dashboard/printers/virtual` and `/dashboard/dev/virtual-printer` addresses are gone.
- The landing page and public guides describe only what a vendor can use: the NIIMBOT B1 over Bluetooth with a helper device. The WiFi and 4G printer claims are gone, the Bluetooth guide's steps follow the order the dashboard allows, reconnecting after a reload is stated, and they say printing labels needs a paid plan or an event pass.

- Print-status callbacks from the Feie cloud find their job through an index instead of scanning the jobs table (migration `0023`).

## [0.16.0] - 2026-12-23

### Added

- `GET /api/v1/print-locations/status` now returns `registered` in every 200 answer, so a calling kit can tell a location with no printer from one PrintKit has no active record of.
- Dashboard: every signed-in page and its loading skeleton now wrap in the shared `PageContainer` at one of two widths (full for overview, printers, history and the label designer; a centred form width for Bluetooth, choose a printer, setup and virtual printer), so pages no longer change width between routes. The label designer is a canvas tool and now uses the full width instead of a `max-w-6xl` cap. A new test fails when a dashboard `page.tsx` or `loading.tsx` carries a `max-w-*` class.
- Label designer: an "Add text" button in the toolbar adds a text box and opens it for typing straight away, and double-clicking any custom text on the label edits it in place (Enter or clicking away saves, Escape cancels, one Undo step). Selecting an order field now says it is filled from each order and points to the text box for your own words. A "Show as printed" toggle shows the label in black and white as it will print.

### Fixed

- Label designer: on a crowded label "Add text" now also tries narrower boxes, after the shorter heights, before it places the new box over another element.
- Tests: the canvas zoom and layers panel text walk-throughs have a 60 second timeout, because each re-renders the whole designer many times and timed out under load. Run alone, the canvas zoom test takes 8.8 s here and 10.1 s (a failure) on staging, and the layers panel test 5.7 s here and 8.8 s on staging, so the timeouts do not hide a cost this branch added.

- Label designer: "Add text" now places the new text box in a free spot instead of on top of the order number, keeps it selected and in edit mode, does nothing once the text limit is reached, and gives each toolbar its own accessibility id.
- Label designer: the canvas now shows the text and fill colours you pick instead of always black and white, so changing colour is visible. Printed output is unchanged (still 1-bit).
- CI: the workflow token is now read-only by default (`contents: read`), closing CodeQL alerts #9 to #13 (`actions/missing-workflow-permissions`).
- Dependencies: the pnpm override pins `qs` to 6.17.1 for every version below 6.16.1, closing GHSA-6pq8-jhm2-2vcw (moderate).
- Dependencies: the pnpm override pins `minimatch` to 11.0.10 for every version from 7.0.0 up to 11.0.10, closing Dependabot alert #42 (GHSA-3924-r96c-gp9w, low severity).
- Dependencies: the pnpm overrides pin `semver` to 6.3.2 (6.0.0 up to 6.3.2) and 7.8.6 (7.0.0 up to 7.8.6), closing Dependabot alert #43 (medium severity). The bridge agent's npm lockfile moves `semver` to 7.8.6 too, closing alert #44. `vite` is pinned to 6.4.6 for every version below 6.4.6, closing the critical GHSA-p4f5-76q4-ffq7 advisory (staging was on 6.4.5).

### Changed

- Moved @merqo/ui from 0.81.0 to v0.85.1 (3a99300): the shared legal documents are now version 2026-12-27, the Privacy Policy discloses the daily encrypted database backup stored on GitHub, and vendors re-accept on their next sign-in. From 0.84.0, a cached acceptance under 24 hours old also stands when merqo gives no definitive answer.
- Label designer: the page loads the saved design and the booth's printer at the same time, so it opens sooner.
- Bumped @merqo/ui from 0.76.0 to 0.81.0 (d28772f): PricingLadder billing toggle and paywall sections, DataTable header nodes and word-boundary wrapping, FoundersSpots "Limited spots", SkeletonReveal, Input/Textarea `showCount`, skeleton `delayMs`, StatTile `animateValue`, TabsList sliding indicator, popovers scale from their trigger.
- Moved @merqo/ui to v0.76.0 (1f2df33). 0.75.0 adds an optional `onDestroyed` to the tour components and 0.76.0 adds `PageContainer` and `findPageWidthViolations`; neither changes anything this kit already used.
- Align with @merqo/ui standards: the label designer's selection frame, name tag and resize handles use theme tokens instead of blue and white, the layers warning uses the warning text token, the phone and viewport checks use `useMediaQuery`, the offline recheck uses `usePolling` (so it also refreshes once straight away), and the local `Notice` is replaced by the shared `Alert`.
- Label designer: help that only showed on hover now works by touch. The Layers card has an (i) tooltip, Undo and Reset show their names on touch screens and describe themselves to screen readers, tapping a blocked Delete shows why, and the Text and Logo entries in the Add menu state their limits in visible text. A tapped reason clears when the button loses focus or the reason changes. The small labels use `text-xs` instead of 11px.
- Printers: the "More" menu on each printer card, which held a single item, is now a direct "Change printer" button, and on phones each test button gets its own full-width row with normal padding and its (i) beside it. Tablet and desktop layouts are unchanged.
- Printers: tidier printer card on phones. The action buttons and test buttons sit in even two-column grids (an odd last button spans both columns, each test keeps its (i) beside it), long booth and printer names truncate instead of pushing the remove icon, and the "View setup steps" link no longer breaks mid-phrase. Tablet and desktop are unchanged.
- Printers: the offline note in "Test this printer" is now an (i) tooltip beside the heading, and on wide screens the action buttons line up with the test buttons.
- CI: the mutation check skips staging -> main promote PRs and no longer fails on a 10-minute cap for large lib diffs; `staging-sync` now opens a "sync main into staging" PR when main and staging diverge.

### Security

- Dependencies: the pnpm override pins `parse5` to 8.1.1 for every version from 7.0.0 up to but not including 8.1.1, closing GHSA-wp8c-jm64-5g84, a high-severity denial of service in the HTML parser that jsdom pulls in for the test suite.

## [0.15.0] - 2026-12-10

### Fixed

- Label designer on phones no longer scrolls the page: the footer and main padding are dropped while the designer is open, so the page is exactly one viewport tall.

### Changed

- "Test this printer" box is more compact: the test buttons sit in one row, and each one's description moved into an (i) tooltip beside it.
- Background polling is slower to cut Vercel Active CPU: the bridge heartbeat runs every 60 s (was 20 s), the dashboard auto-refresh every 60 s (was 30 s), and a printer counts as online for 150 s after it was last seen (was 60 s), so an offline printer can take up to 150 s to show as offline.
- Label designer on phones: the bottom bar is an evenly spaced grid with Bold, Italic, Colour, Text style and one Position control (Done is pinned at the end, so it fits 360px; Underline is in the Text style sheet and More menu), replacing the separate Position and Align on sticker buttons. Text size is now a full Text style sheet (size, B/I/U, colour, fill, alignment). The floating More button opens a menu of all actions for the field. Header, toolbar and canvas spacing is tighter. The "Printer label is … · Match" notice next to Width and Length is gone. The Colour button opens a colour-only sheet. The canvas and the page bottom space are sized from the measured bar height, so nothing sits under the bar. The offline printer's refresh icon spins for at least 0.6 s and keeps focus. More-menu toggles have icons, and the menu scrolls when short.
- Printers: the printer card is tighter. The booth name now has its status beside it, with the model and connection type underneath. Remove printer is a small trash icon at the top right of the card instead of a button in the action row. The test actions sit in one "Test this printer" group (beside the actions on large screens) that says what each prints: "Print test label" is one sample sticker, "Print test receipt" (was "Send test receipt") is a sample order printed as a customer receipt and a kitchen copy. Each printer shows only the test that fits it, and the offline note appears once.
- Moved @merqo/ui to v0.74.1. Dialog and alert dialog content now default to a `minmax(0,1fr)` grid column, so a wide child can no longer widen the dialog. The print preview dialog image already has `max-w-full`, so nothing clips.
- Moved @merqo/ui to v0.74.0. The footer no longer reserves bottom space for BackToTop unless asked, so it is shorter on phones; the landing page and the Bluetooth printers guide, which render BackToTop, pass `reserveBackToTop`.

### Fixed

- Label designer on phones: the canvas no longer overlaps the bottom bar (its minimum height was taller than the space left above the bar), so the whole canvas is visible without scrolling. The More menu keeps an 8px gap from the screen edge, its style and alignment items are slightly tighter, and all three alignment items have icons.
- Label designer: the Text size field in the Editing card is wide enough to show values like 2.3 and 30.0 in full next to the mm suffix, and its number spinner no longer takes space.
- Label designer: every layer row is one compact line on touch screens too. Forward, backward and remove moved into a "More" menu on touch, and the Layers list no longer adds a second scrollbar inside the side panel on large screens.
- Label designer: "Add field" is a "+ Add" menu in the Layers card header (fields, Text, Logo), the Layers card collapses and remembers it, and the Editing card sits above Layers. The offline print blocker no longer repeats under the toolbar; the Print test button still carries it.
- Label designer: dropping an image on the Logo button is gone; logo upload, replace and remove now live in the Layers "+ Add" menu.
- The Printers eyebrow is dropped from the designer, new printer and bridge pages, where the back link already says Printers.

### Added

- Label designer: text colour and fill take any colour from a Docs-style picker (an "A" over a bar for text, a paint bucket for fill; presets plus a custom colour). Printers stay black and white, so dark colours print black and light ones white; older designs are unchanged. Each choice shows what it prints as, and the fill palette offers only colours that print. Text can go down to 1.0 mm, with an "Under 1.5 mm may not print clearly." hint, and the quick toolbar gains Italic and Underline.
- Label designer: "Align on sticker" is two labelled rows of three (horizontal, then vertical) instead of a wrapping row.
- Label designer: the Editing card has two text rows, size with Bold, Italic and Underline, then align, text colour (black or white) and fill (none or black), drawn in the preview and on the printed label. Older designs are unchanged. Font size now moves in 0.1 mm steps, the side panel keeps its width when Layers collapses, and the Layers list scrolls after about 7 rows.

- Label designer: a Canva-style editor on phones (below the `sm` breakpoint). The canvas fills the screen and a bottom bar of labelled icons changes with the selection (Add, Layers, Label size, Preview, Print test; or Text size, Bold, Align, Position, Align on sticker, Delete, Done). Each opens a bottom sheet with the existing panels, the floating toolbar becomes a Delete / More chip, and a disabled Print test explains why when tapped. Tablet and desktop layouts are unchanged.
- Label designer: drag a layer row to reorder it, like Canva. The row follows the pointer and the others slide aside; it works with mouse, pen and touch (long-press), auto-scrolls the list, and Escape cancels. One drop is one Undo step.

### Fixed

- Label designer: on desktop the editor is now a Canva-style one-page layout. The canvas fills the space below the header, the side panel scrolls on its own at the same height, and the zoom bar stays pinned at the bottom of the canvas. On phones nothing is wider than the screen, the Save button stays visible, and the quick element toolbar is a single scrolling row instead of wrapping over the label.

- Label designer: the field editor's Text section is compact. The "Text" heading is gone, and the size input, Bold (now an icon toggle) and alignment sit on one row.
- Label designer: a sticker that fits the canvas by height no longer shows a 1px vertical scrollbar (the canvas height now leaves room for the border); zooming in still scrolls.
- Label designer: the toolbar no longer overflows horizontally (Save spilled past the card at 1920px) or clips the Length input under the printer status pill on phones. It now holds editing actions only and wraps instead of clipping.
- Label designer: the sticker preview fits the canvas by width and height for every allowed size, so a tall 50 x 100 mm label no longer needs scrolling.

### Changed

- Label designer: the label size limits moved from a visible line under Width and Length into an info icon with a tooltip (hover, focus or tap), making the toolbar row shorter. The range stays the input's accessible description and an out-of-range value still shows "Allowed ..." in red.
- Label designer: Canva-style field editing. A floating mini-toolbar above the selected element has font size -/+, Bold, text align and Delete (only the controls that apply; locked shows Unlock and a disabled Delete). The side panel is compact: Text first, a collapsed "Position & size" section with mm suffixes, "Align on sticker" buttons, and an icon-only Remove. Every action is one Undo step.
- Label designer: a Layers panel replaces the Fields chips. Layers list front to back with hide, lock, delete and reordering by drag, buttons or Alt+Arrow, each one Undo step. Hidden layers are not drawn or printed; locked layers cannot be moved, resized or edited on the canvas.
- Label designer: "+ Text" adds your own text (1 to 80 characters, up to 5 per sticker).
- Label designer: the booth (or booth select) and the printer status pill moved from the toolbar to the page header title row. The toolbar is Width x Length, Undo and Reset, Preview, Print test and Save. The Logo button moved to the "Add field" card as "+ Logo". Each size input shows its allowed range (the printer model's width range, otherwise the sticker limits) and flags an out-of-range value as you type. The "Printer label size differs" side card is now a small "Match" chip under the size inputs, shown only on a mismatch.
- Label designer toolbar redesign: on phones it is two rows (size and printer status, then Undo, Reset, Logo, Preview, Print test and Save, with Logo and Preview as icon buttons); from lg it is one row of groups split by dividers (size, history, Logo, output with the status pill) with Save pinned right. Behavior is unchanged.
- Label designer: the toolbar is grouped into Booth, Label size (Width and Length with mm beside each narrow box), printer status, then Undo and Reset, and Logo, Preview, Print test and Save, with even spacing and one button height. Logo upload moved from the Add card into a toolbar Logo button (Replace and Remove once a logo exists). The zoom control now sits on the canvas card with no empty gap below it.

### Removed

- Label designer: "Add Queue position" is no longer offered. Saved designs that already contain it still render, select and delete.

### Added

- Label designer: Ctrl+Z (Cmd+Z on Mac) undoes the last change while focus is in the designer, except inside text and number fields where the browser keeps its own undo.
- Sticker templates: new `text` element for fixed vendor text (1-80 characters, up to 5 per sticker), rendered with the same font, wrapping, alignment and auto-fit as field text. Elements are drawn in array order, later on top. Every element also accepts optional `hidden` (skipped in preview and print, and no longer blocks the queue-number slot) and `locked` (editor-only) flags. Data and rendering only; the designer UI comes later.
- Printers, Add printer and Bluetooth bridge: the "no booths" empty states now say which account you are signed in as and to use the same one in QKit.

- Label designer: tests pin that typing a Width or Length is one Undo entry (size and field positions restored together), and that width then length are two.

- Printers: "Add a booth in QKit" link and a note that booths are added or removed in QKit.
- Printers: Remove printer is now a visible button with a trash icon after More on each booth card instead of sitting in More, and focus returns to the control that opened the confirm dialog.
- Printers: platform admins can use the virtual printer on production to prove the print chain without hardware. Everyone else still gets a 404 there.

- Label designer: zoom controls (zoom in, zoom out, Fit, and Ctrl or Cmd with the mouse wheel, 25% to 400%) and a label that fills the preview area by default, so tall labels such as 50x60 are fully visible.

### Changed

- Label designer: a slim Canva-style toolbar replaces the booth pill row, the button row and the explanatory paragraphs. The booth is a select, size is inline, the printer state is a status pill with a retry icon, and Save is the primary action next to Preview and Print test.

### Fixed

- Printers: production now offers only printers tested on real hardware (the picker hides the rest and setup refuses them). Staging, preview and local dev still list every model; printers already set up are unaffected.
- Dashboard: History and Printers now fill the same width as Overview instead of a narrower column; their loading skeletons and the error page match.
- Printers: a Bluetooth pair error no longer breaks the card's button row; the message sits on its own line.
- Label designer: changing the sticker width or length no longer fails with "Some fields extend past the new size". Fields that would stick out are moved inside the margins (or shrunk if they are bigger than the label), and one Undo restores the old size and positions.
- Printers: the offline hint link ("View setup steps" on Printers, "Go to Printers" on Overview) now has a tap-sized hit area on phones.

## [0.14.0] - 2026-12-06

### Added

- merqo API: `GET /api/merqo/print-jobs`, a bearer-authenticated read-only print-job feed across vendors (filter by status or vendor email, 24h per-status counts) for the merqo hub's admin triage page.
- History: a Cancel button on each waiting label and a "Cancel all queued" button (with a confirm step stating the count), so labels piled up behind an offline printer do not all print when it reconnects. A cancelled label is marked failed with the reason "cancelled", the kit is told as for any failure,, it is not logged as a print incident, and it can be printed again. Labels a printer claimed first are reported as already sent.

### Changed

- Dependencies: `@merqo/ui` re-pinned from 0.70.0 (670fdb6) to v0.73.2 (ab2e6b1), which bumps the shared Privacy Policy to version 2026-12-06 (new "Order receipts by email" section, Resend as a sub-processor). Vendors re-accept privacy on their next sign-in.
- CI: `readme-freshness` no longer asks for a README when only `CHANGELOG.md`, `package.json`, `pnpm-lock.yaml` or `.claude/harness.json` change.
- CI: the changelog, readme-freshness and comment-hygiene jobs read the PR's current labels at run time, so adding a skip label and rerunning the failed job is enough.
- Printers: Design label is now a visible button in each printer row instead of sitting inside the More menu.
- The pre-push hook now checks only files changed since the merge-base with `origin/staging` (prettier, eslint, related vitest tests) plus `tsc --noEmit`, instead of the full check and test suite. CI still runs everything.

## [0.13.1] - 2026-12-05

### Fixed

- A failed label order creation (`create_label_batch` error or no row returned) and an incomplete receipt pair now write one runtime log line with the database error code, message, details and hint, so a 500 from `POST /api/v1/print-jobs` can be diagnosed. The log never includes the payload, labels, vendor id or secrets.
- Printers list and virtual printer: buttons are at least 44px tall on phones, and the virtual printer booth picker fits a 390px screen.
- A QKit label that cannot print now says why: a booth with no printer or a label that fails to draw is marked failed instead of returning an unknown-job error or a crash, and a failed print reported by the browser always carries a reason. Overview shows "N labels waiting. Your printer isn't connected." with a Connect your printer button while labels are queued for a booth whose printer is offline.
- Orders that arrived without a matching booth no longer sit waiting forever. Choosing a booth for one now teaches printkit that booth, so the vendor's other waiting orders from it move to the booth straight away and later orders go there on their own (migration 0020 adds `location_aliases` and `print_jobs.location_ref`). A job still without a booth after 30 minutes is marked failed with the reason `unrouted`, QKit is told, and History explains in plain words what to do. Failure messages for every reason now say what to do next.

## [0.13.0] - 2026-12-04

### Added

- Label orders can carry `payload.queue_position` (integer 1 to 9999); the default label prints it as "Queue #n" under the ticket number. Non-production only: `/dashboard/bridge?dryrun=1` runs the bridge without a printer (after a confirmation, since it marks claimed orders printed) and shows the rendered labels. Label payloads over 4 KB are rejected.
- Saved label designs gain a Queue position field; a design without one shows the position small in the bottom-right corner.
- Receipt jobs: `POST /api/v1/print-jobs` with `job_type: "receipt"` queues a customer receipt and a kitchen copy (no prices) for one order, idempotent on retry. The cloud-poll and Virtual printers render them as variable-height PNGs, Feie sends them through `Open_printMsg` (not hardware-verified), and the printers page has a "Send test receipt" button. Status callbacks report the original order ref with a `variant`, and a receipt sent to a label-only printer fails instead of printing as a label. Needs migration 0019.
- Receipt and kitchen-ticket library: payload schema, 58/80 mm layout, PNG rasteriser and Feie `Open_printMsg` markup (not yet wired into jobs).
- Printer catalog: each model is a label or receipt printer, the add-printer cards show a Label or Receipt badge, and the Feie FP-N80WC (80 mm receipt and kitchen-ticket printer) is listed, untested on real hardware.
- Designer: the selected element has eight drag handles to resize it (clamped to the margins, one Undo step), and Alt/Ctrl+Arrow resizes from the keyboard. Field inputs accept half-typed numbers and clamp on blur or Enter instead of showing an error, and the message area no longer shifts the page.
- Designer: fields can be removed from an X on each chip in the Fields list or with Delete/Backspace on the sticker, as well as from the panel; removal is undoable and the last element stays.
- The first-run panel shows the signed-in account under the qkit step ("Signed in as ... Use the same account in qkit."), so a vendor who sees no booths can tell they are signed in to printkit and qkit as different accounts.

### Fixed

- Undo in the sticker designer keeps the selected field instead of jumping to the first one, and a typed number edit is now one Undo step instead of one per keystroke.
- Onboarding copy: the printer picker starts with every printer shown (the iPad-only filter is off), says "second device" instead of "helper device" and links the guide's "why" section; first-run and booth setup steps link to the printer picker and name the "Print test label" button; the picker, login and no-booth messages link to QKit; the landing title no longer says Bluetooth only; About links the guides; the assign-booth toast says the label is being sent to the booth's printer.
- Printer setup: reopening the cloud setup for a booth that already has an address now says "Your printer is set up" instead of offering "Create the address", which silently broke the working printer. "Make a new address" is a warning-styled button behind a confirm. The steps use plain wording (no CloudPRNT or iPad), an unknown booth link redirects to the add-printer page, and the connected state links to Back to printers and Design label (not for Feie printers).
- Saving a label design now sets the booth printer's label size to the design size, so a design that differs from the catalog default no longer prints shrunken.

### Security

- Resolved the open Dependabot alerts: pnpm overrides `minimatch` copies in the vulnerable range to 11.0.8, and bridge-agent overrides the transitive `zod` to 4.6.6.

### Changed

- The NIIMBOT B1 no longer shows the "New model, still being checked" badge: labels were tested on real hardware at 40x60 with a logo, from the printer page and the designer, with no duplicate labels after a power-off mid-queue.
- The landing page mock shows the dashboard's Connect printer button and Connected status instead of a Printing switch and Pair printer, and the empty Printers and Bluetooth pages say "No booths are ready to print yet."
- Post-Bluetooth-flow sweep: the Raspberry Pi setup can show a new pairing code and links to the guide's Pi section; Design label is hidden for Feie receipt printers; the untested-model badge reads "New model, still being checked"; Overview shows the same offline hint as Printers under an offline booth; /guides gains a plain-words glossary (booth, printer, label, order); and the Bluetooth guide now follows Connect / Reconnect, with the Pi steps under Advanced.
- Bluetooth printers connect from anywhere in the dashboard: the connection, auto-print and heartbeat now live above every page, so moving between Overview, Printers and History keeps the printer connected. A single Connect printer / Disconnect button replaces the Printing switch and Pair button, and the Printers page shows it inline on a Bluetooth printer's row. A header strip shows when the printer is connected or has dropped, and after a reload it offers Reconnect printer for the last booth. Only a reload or closing the tab asks for confirmation; in-app links no longer do.
- Designer: the selected element has a solid outline and name tag on the sticker, and the settings panel is titled "Editing: <name>" with Position, Size and Text sections (Bold toggle, alignment buttons), placed under the Fields list. The logo upload is a styled dropzone with a focus ring and drag-and-drop. "Render print preview" opens in a dialog instead of above the editor.
- AGENTS.md and DESIGN.md use the brand display casing (PascalCase kit names, lowercase merqo). Documentation only.
- Docs: brand display casing in living docs and folder READMEs, with kit names in PascalCase (QKit, PayKit, PrintKit, LoopKit, StockKit) and merqo in lowercase; identifiers, slugs and URLs are unchanged.
- Brand display casing: kit names read PascalCase (QKit, PrintKit) and merqo is lowercase in visible copy, bridge-agent log lines and tests, and `@merqo/ui` is updated to 0.70.0 (670fdb6), whose `kitDisplayName` does the same in the shared footer, about copy and metadata.
- A booth with no saved design now starts from a layout that fits its paired printer: a hand-laid 50x30 mm landscape label for the standard size, the portrait default fitted to any other size, and the plain default for Feie or no printer. Text whose printed size is under 26 px (after any scale-to-fit) now uses the bold face, because regular strokes break apart under the 1-bit threshold; existing saved designs and queued job snapshots will therefore print bolder.
- Updated `@merqo/ui` to 0.69.1: the shared `AboutMerqo` copy says qkit has finished its pilot and the other kits are deployed and in early access (0.69.0), and that printkit prints on a receipt or label printer, not only Bluetooth (0.69.1).

## [0.12.0] - 2026-12-02

### Changed

- Updated `@merqo/ui` to 0.68.0: the account menu's Text size is now a submenu ("Text size Â· 100%") with a preset list, under a new Preferences group.

## [0.11.2] - 2026-12-01

### Changed

- Bridge mode persistence now uses the shared `readStored` / `writeStored` helpers from `@merqo/ui`; stored values are unchanged.

### Fixed

- Removed a duplicated cross-spawn override that broke installs.

## [0.11.1] - 2026-12-01

### Security

- Removed the second, weaker Content-Security-Policy (`script-src 'unsafe-inline'`) from `next.config.ts`. `proxy.ts` is now the only source of the CSP, so every response carries one policy: a nonce on per-request routes, the static policy elsewhere.
- Pinned `cross-spawn` to 7.1.2 through a `pnpm-workspace.yaml` override to clear GHSA-ghv9-86vm-4v8m.

### Fixed

- Zero-booth vendors: the label designer shows a "No booth to design for yet" empty state instead of "Page not found", the "turn on printing" step always links to qkit (defaulting to https://qkit.merqo.io), and the Overview hides its "Your booths" eyebrow until a booth exists.

### Added

- Label designer: a "Match printer size" button on the printer size note rescales the whole design to the paired printer's label (positions, boxes and text size), and a rejected Width or Length change now says fields extend past the new size and what to do.
- Test labels: the cooldown is now 15 seconds and a refused re-print in the designer reads "Printer is busy, try again in Ns" instead of an error; the designer rechecks an offline printer every 15 seconds (plus a "Check again" button), re-saves once if the design changed mid-save, says when the saved design could not be used, and notes that Feie printers print the standard label. The test-print online check honours the virtual printer's longer window.
- Label design: a "Print test label" button in the designer that saves a changed design, then sends a sample order to the booth's printer (off with a reason when the booth has no printer or it is offline). A booth picker replaces the 404 for vendors with several booths. New fields and logos land in a free spot instead of on top of existing ones. The rendered preview stays visible until the design changes and no longer waits forever on a stalled request.

### Changed

- The landing at `/` is redesigned to match qkit's: a restyled hero, a tappable "one story, two devices" section on the shared `DeviceStory` (the customer's phone ordering and the vendor's dashboard with the NIIMBOT B1 label coming out, across pair printer, order in, label prints and job in history), a value section, and the FAQ and closing call on the same rhythm. The scroll-played `PrintJourney` is removed.
- "Print test label" from the Printers page now prints the booth's saved design with a sample order (#001, items, booth name) instead of the generic "#TEST" label; with no saved design it still prints the default label. The designer no longer says that orders and logos are not printed yet: both are, except on Feie printers, which print the standard label.
- Label designer controls use the shared `@merqo/ui` button, label and section-title styles, with 44px tap targets on touch.

### Fixed

- Bridge sample label and README text showed replacement-character boxes instead of "Ã—" and "â€”"; a test now rejects U+FFFD in `src`.

## [0.11.0] - 2026-12-01

### Added

- Vendors can scale dashboard text from a "Text size" row (A-, percent reset, A+) in the account menu; the choice is saved per browser.

### Changed

- Public pages follow the `@merqo/ui` standards: a new `/guides` index (it used to 404) lists the guides, the nav gains a Guides link, and the Bluetooth guide gets a back link and the shared card-title heading recipe.
- First-run journey polish: the Overview shows a "Design your label" card once a booth has a printer but no design, first-run steps say "Add your printer" and "Print a test label", the printer setup step explains CloudPRNT, the Choose a printer empty state uses the shared `EmptyState`, and Overview links keep a 44px tap height. The setup page's `notFound()` for a bad printer or booth is now tested.
- Repinned `@merqo/ui` to 0.67.0 (8d2da3a), which adds the shared type scale and the account menu text size control (0.66.0), plus csv, `useMediaQuery` and stored-value exports.
- Dashboard chrome follows the `@merqo/ui` standards: the Bridge panel uses the shared `Label` and `FormError`, section titles use the `text-base font-semibold` recipe, and the nav active state is covered by tests.

## [0.10.0] - 2026-12-01

### Added

- The virtual printer now stays online in a background tab (its poll clock runs in a Web Worker), resumes after a page reload, has a Stop button, shows online status, last poll time and label count, and displays printed labels large and crisp with time and job reference. The dashboard gives virtual printers a five minute online window.
- A public landing at `/` for signed-out visitors: an "In build" badge, a hero that acts out a label printing as a qkit order lands, a three-step journey (pair printer, order in, label prints), three FAQ rows linking the Bluetooth printer guide, and a closing sign-in call. Built from the shared `Journey`, `PhoneFrame`, `FaqRows` and `ClosingCall` in `src/components/landing/`. Signed-in vendors still go straight to `/dashboard`.

### Changed

- The footer now uses the compact single-row layout with the same tagline and copyright as qkit.
- Printer picker select is 44px tall on touch screens.
- Repinned `@merqo/ui` to 0.65.1 (35444a3), which also brings in 0.65.0. In the signed-in landing header the Dashboard link now sits evenly beside FAQ and About from `sm` up (4px from About, was 16px). Its plan-catalog and pricing changes do not touch this kit.
- Repinned `@merqo/ui` to 0.64.1 (855c2fd). The shared `authErrorMessage` matches rate-limit and network messages on word boundaries; no exports changed.
- Repinned `@merqo/ui` to 0.64.0 (1de01b1), which fixes the React #441 crash when `Timestamp` is server-rendered and normalises the legacy `starter` tier to `qkit`.
- Repinned `@merqo/ui` to 0.63.0 (13c3d3f). Added `--gold` and `--gold-foreground` tokens (light and dark, contrast tested) for the shared gold `Badge`. The history filter uses the shared `SegmentedControl` in link mode, the bridge panel uses the shared `useLeaveGuard`, and `AutoRefresh` uses `usePolling` with refetch on focus. The local `SegmentedControl` and `use-leave-guard` are removed. The legal-accept spoofed-first-hop check was already covered by `clientIp`.
- The printer setup "waiting for printer" step stops polling once the printer reports online; a test pins that and the virtual printer's failed-poll handling. The legal README now describes the shared `clientIp`.
- Legal acceptance records the real client IP through the shared `clientIp` (last forwarded hop, not the client-supplied first one) and posts via `createMerqoClient`; device tokens hash through the shared `digest`; the info "i" button is a 44px target on touch screens; loading skeletons use the shared `ListSkeleton`/`Skeleton`; the Bluetooth guide title uses `PageHeader`.
- Sign-in, reset-password and the shared copy now come from `@merqo/ui` instead of kit-local copies: `/login` renders `AuthShell` and `LoginForm`, `/reset-password` wraps `ResetPasswordForm`, auth errors use `authErrorMessage`, `Alert` comes from `@merqo/ui/primitives`, and the virtual printer shows times with `formatTime` (Singapore time). `src/lib/auth-errors.ts` and `src/components/ui/alert.tsx` are removed. Visible changes: auth error lines are slightly shorter ("Could not sign in. Try again."), a reset-link request and a failed password update show inline instead of as a toast, the email format check is the browser's own, and the footer line sits under the login card. Reset-password still states no length rule of its own.
- The Printers setup page's "waiting for your printer" check and the virtual printer's poll use the shared `usePolling`: they run at once, then on the interval, and pause while the tab is hidden. The bridge heartbeat keeps its own timer so a tablet with its screen off still reports online, and `AutoRefresh` keeps its own because it must not refresh on mount.
- Repinned `@merqo/ui` to 0.62.1: new `AboutMerqo` copy (qkit running in a pilot, printkit listed) and 44px tap targets in the shared `Footer` and `LandingNav`. The landing's hero buttons, demo buttons, header Sign in and the Bluetooth guide links are now at least 44px tall too.
- `/` is now indexable in production: `robots.ts` allows only the root and its page metadata drops noindex. Every other route and every preview stays noindex.
- `@merqo/ui` is pinned to 0.61.1. The History created column and cards render `<Timestamp variant="datetime" />`, and the printer status row uses the shared `formatDateTime`; the kit's own `src/lib/utils.ts` date helper is removed. Output is unchanged (Singapore time, "22 Aug 2026, 6:00 pm"). The shared `GlobalError` fallback heading now reads "Could not load the app" (was "Something went wrong").

## [0.9.1] - 2026-11-23

### Fixed

- `/dashboard/history` crashed on every load (React error #441 in production): the page passed `next/link` as `LinkComponent` from a Server Component into the client `SegmentedControl` added by the 0.63.0 repin, and a function cannot cross that boundary. The filter now lives in a client `HistoryFilter`, with a test that fails on any function prop in the page's server output.
- An unknown `/dashboard/...` URL now renders the dashboard not-found page inside the dashboard nav and header instead of the bare root 404, via a `src/app/dashboard/[...slug]` catch-all.

### Added

- Printers, History, Label design, printer setup and Bridge now each have a loading skeleton matching the page's width and shape,, and the dashboard has a not-found page with a "Back to overview" link.
- Dashboard sub-page widths follow two tiers: list pages (printers, history, error, loading) use `max-w-lg md:max-w-4xl`; form and flow pages (new printer, setup, bridge, virtual) share `max-w-2xl`. The overview stays uncapped.
- `@merqo/ui` is pinned to 0.57.0 and `AppLinks` (`src/components/app-link-provider.tsx`) mounts its `AppLinkProvider` with `next/link` in the root layout, so the shared client components navigate client-side without a `LinkComponent` prop.
- `DESIGN.md` records printkit's public-page values (no landing by design) and the places the public pages still break the shared rules.
- Reset-password: a rejected weak password now says which rule failed (length, character mix or a known breach), using the limits Supabase reports. The new-password field has a tap-friendly requirements hint.
- `/auth/confirm` page and `POST /auth/confirm/verify` for emailed links that carry a `token_hash` (reset, signup, invite, magic link, email change). A GET never consumes the token; only the Continue button's POST does. A recovery link opens the same 15-minute recovery window as `/auth/callback`, through the shared `setRecoveryWindowCookie`. Failures go to `/login?error=link`, which the login page now explains. `/auth/callback` and every `redirectTo` are unchanged.

### Changed

- Bumped `@merqo/ui` to 0.60.0 (from 0.59.1): the Terms "Fees and billing" section changed and the legal version date moved, so signed-in vendors are asked to accept the new terms. No code changes were needed.
- History and Overview jobs list switch from table to cards at `md` (768px) instead of `sm`, so portrait tablets get the uncramped card layout.
- Bumped `@merqo/ui` to 0.59.1: the public pages' About link goes through `LandingNav`'s `links` prop, so it collapses into a burger menu on phones.
- `/legal/terms` and `/legal/privacy` render `@merqo/ui`'s `LegalPage` through a local `"use client"` wrapper (`legal-page-client.tsx`) with the printkit wordmark linking home; `/legal/accept` uses the shared `AuthShell` and `AcceptTermsForm` (the local `accept-form.tsx` is deleted, the "Sign out instead" exit stays). The printer setup "Copy address" button is the shared `CopyButton`.
- The account menu shows the stall name through the shared `accountLabel` fallback (name, then email local part, then "Account"), so the dashboard and landing nav match and the full email is no longer shown. `@merqo/ui` repinned to v0.58.0.
- Bumped `@merqo/ui` to 0.56.0 (from 0.54.1). The public pages' account menu is now the shared `LandingAccountNav` with `toNavUser`: the name comes from the merqo vendor profile (stall name) before the sign-in name, and printkit is listed in Switch products. `LandingAccountMenu` and `nav-account.ts` are removed.
- Bumped `@merqo/ui` to 0.54.1 (from 0.54.0): the legal gate no longer caches a failed legal-status check, and idempotent Supabase and merqo requests retry once on a dropped connection, which fixes the sign-in loop back to `/legal/accept`.
- Bumped `@merqo/ui` to 0.54.0 (from 0.49.1); no code changes were needed.
- The public About page's call to action now reads "Read the Bluetooth printer guide" and links to `/guides/bluetooth-printers` instead of sending signed-out visitors into `/dashboard/printers`.
- Bumped `@merqo/ui` to 0.45.1. The root error page and `not-found.tsx` now render the shared `ErrorPage` and `NotFound` with the same copy, and the root page shows a "Reference" line with Next's digest when one is supplied (the dashboard error page stays local because it renders inside the dashboard layout, and the shared page is a full-screen card); the job history empty state is the shared `EmptyState`; the sticker designer's save error is the shared `FormError`.
- Added `src/app/global-error.tsx`, rendering the shared `GlobalError`, so a failure in the root layout shows a branded page.
- Bumped `@merqo/ui` to 0.44.2: reworded terms, privacy policy, pilot agreement and About text (charging and incorporation are conditional, Merqo is a personal software project); legal version 2026-11-10 makes signed-in vendors re-accept.
- `src/components/wordmark.tsx` is now a thin wrapper over `@merqo/ui`'s `Wordmark`, keeping only the printkit letters and magenta accent. The nav, dashboard nav and footer pass their `text-*` size explicitly because the shared shell always sets one.
- Bumped `next` and `eslint-config-next` to 16.4.6, which fixes GHSA-mfr8-8qww-v76h (fixed in 16.4.5).

### Fixed

- Accessibility: sticker designer elements are keyboard-operable (Tab, arrow keys move 1 mm, Shift+arrow 10 mm, clamped to the printable area like dragging) and named "Move <field>"; drag state also clears on lost pointer capture. The printers "More" menu is now the shared `DropdownMenu` (Escape close, focus return, `aria-expanded`), and the printer online/offline text is announced politely when it changes.
- The dashboard Overview and its loading skeleton no longer cap at `max-w-4xl`, so they fill the same `max-w-7xl` width as the other Merqo kits.
- Signed-in pages that render the site nav no longer return a 500. The Server Component nav passed next/link as `LinkComponent` to the client `LandingAccountNav`, and a function cannot cross that boundary. The nav now uses the library's plain anchors for the Dashboard and menu links.
- Signed-in vendors on `/about` and the Bluetooth guide now get a Dashboard link and the account menu (avatar, Get help, Feedback, Sign out) in the nav instead of a Sign in button that only bounced them to the dashboard. Signed-out visitors see the same nav as before.
- The reset-password form no longer enforces a hardcoded 8-character rule on the client. Supabase owns the password policy, which differs per environment, so a weak password now shows the server-derived reason.

## [0.9.0] - 2026-11-10

### Added

- The password reset page shows a loading placeholder while the recovery session is checked.
- `knip.json` and a close-out sweep note (`docs/meta/2026-10-24-fresh-eyes-sweep.md`) with the dead-code result, deferred items and owner decisions.
- Printers page: one shared dashed setup-steps empty state, the test print button is disabled with a plain note while the printer is offline, and the More menu closes on outside click and Escape with a 44px touch trigger.
- The dashboard avatar menu has a "Bluetooth guide" link, and the dashboard `<main>` uses the same `px-5 py-7` spacing as qkit.
- `POST /api/merqo/entitlement` (bearer `MERQO_PROVISION_SECRET`) receives merqo's per-vendor entitlement into `printkit.vendor_entitlements` (migration 0017).
- `PageHeader` takes optional `eyebrow` and `action` props and a larger responsive title.

### Changed

- Removed the unused `@eslint/eslintrc` and `@tailwindcss/typography` dev dependencies and stopped exporting constants and types that nothing outside their module reads.
- Bumped `@merqo/ui` to 0.44.1: the `verifyKitAuth` per-slug bucket now counts failures only, so a valid key is never blocked.
- `clientIp` now returns null for a header value that is not an IP or carries a port, so pairing falls into the strict `pair:noip` bucket and pre-auth checks skip the per-IP bucket.
- `verifyKitAuth` rejects kit slugs longer than 64 characters and runs a decoy-hash comparison for unknown slugs, so response time does not reveal which slugs exist.
- Replaced kit-local copies of pieces `@merqo/ui` ships (`useAsyncAction`, `ElevatedCard`, `ActionResult`, `safeRedirectPath`, `merqoBaseUrl`, `themeProps`, the proxy and CSP) with the shared exports and deleted the copies. The Supabase clients, rate limiter, kit auth and callback, and legal gate are now thin adapters over `@merqo/ui`. `merqoNoLocalCopies` is enabled in `eslint.config.mjs` so local copies cannot return; `brand-icon` and `segmented-control` stay local because they add printkit-only variants. Vitest inlines `@merqo/ui` so module mocks reach the shared code.
- The local shadcn copies of `badge`, `button`, `input`, `label`, `select`, `switch` and `tooltip`, and `cn`, are replaced by `@merqo/ui/primitives`; only `alert` stays local. A touch-size test of the shared `Button` replaces `button.dom.test.tsx`. The assign-location `SelectTrigger size="sm"` is now 44px on touch screens (was 40px).
- Re-pin `@merqo/ui` to v0.44.0 (commit `250a4edd5399809b3c182cd381ba310d12dec5a7`) with matching build permission. The new legal text (`LEGAL_VERSIONS` 2026-11-08) makes vendors re-accept the terms at their next visit.
- `@merqo/ui` moves to 0.42.1. Dashboard pages use its shared `PageHeader` (the local copy is gone; a small `PrintersBackLink` fills its back slot) and the remove-printer confirm uses its `ConfirmDialog`: a failed removal now shows its message inside the dialog, which stays open for a retry, instead of a toast. The page title is slightly tighter and the description is no longer capped at a reading width. The link-based `SegmentedControl` and the printer picker chips stay local.
- The virtual printer page moved from `/dashboard/dev/virtual-printer` to `/dashboard/printers/virtual` (the old path redirects permanently, query string kept) and uses the shared page header. When label printing is blocked, the test print and reprint messages now link "Upgrade in your Merqo account" to the Merqo dashboard; API and kit responses keep the plain message and error code. The Merqo base URL lives in one helper (`src/lib/merqo-url.ts`).
- The label designer is now called "Label design" and the Bluetooth page "Connect a Bluetooth printer" (was "Sticker designer" and "Bridge mode"). The on/off switch there reads "Printing", and the printer links, setup steps, leave warning and Bluetooth guide use the same names. Wording only; nothing works differently.
- Printer copy: "Serial number" and "Key" replace SN and KEY, setup errors say what to do next, booths without a printer read "No printer yet", and the virtual printer is named "Virtual printer" without a brand. New virtual printers get that name; existing rows keep their stored name. Removing a printer opens a modal dialog (Escape or Cancel closes it, focus returns to More) with "Remove printer" and "Removingâ€¦". Picker chips are 44px tall on touch screens.
- Dashboard pages share one header: every page has an eyebrow, and the child pages of Printers link back to it. The per-booth Design label link is gone from the Overview booth list.
- Release flow is now `feat/*` | `fix/*` -> `staging` -> `main`. Vercel's git integration deploys `staging` (`vercel.json` `git.deploymentEnabled`) and CI also runs on pushes to `staging`. `staging-sync` only fast-forwards `staging` after a promotion; the `VERCEL_STAGING_DEPLOY_HOOK` deploy hook is retired.
- A signed-in visitor who opens `/login` is sent to the dashboard (or a safe `next` path). A failed-callback `?error=` and an open password-reset window still show the form.
- Public shell: the top bar offers "Sign in" instead of "Dashboard" to visitors, About and the Bluetooth guide use one filled button (sign in) with a text link for printer setup, the 404 and root error pages say "Back to overview" and tab titles read "printkit | Overview".
- Sign-in, password reset and legal accept use plain sentence-case copy. Supabase auth errors map to short next-step messages (`src/lib/auth-errors.ts`) instead of showing raw text, the login email is validated inline, and the legal accept page gains "Sign out instead".
- History shows a card list on phones (table from `sm` up, also on Overview), hides Reprint on test prints, filters with an "All labels / Needs a booth" control (`?unrouted=1` still works), and says "labels" instead of "jobs". Empty placeholders read "None" / "Not given" instead of em dashes.
- Every `Button` size is at least 44px tall on touch screens; `TextLink` gets a clearer focus ring.
- Label print jobs (`POST /api/v1/print-jobs` and the dashboard test label) now require a live paid entitlement or a running event pass. Kits get 403 `labels_not_entitled`; a failed lookup fails closed (503 on the API). Vendors with no pushed entitlement are blocked until merqo pushes.
- Vercel builds from git only for `main` (`vercel.json` `git.deploymentEnabled`), so PR and branch pushes no longer use up the Hobby daily deployment cap. Staging still deploys through the staging-sync deploy hook; ad-hoc previews come from the `vercel` CLI.

### Security

- Label-job payloads are cleared 90 days after printing (after creation for a job never printed), as the privacy notice states, by a daily `printkit-retention-purge` job (migration 0018). Job rows stay for history and metrics.
- Expired bridge pairing codes are deleted a day after they expire.
- Reprinting a label older than 90 days returns a clear error instead of printing a blank label.
- Rate limiter picks the client IP from `x-vercel-forwarded-for`, then `x-real-ip`, then the last `x-forwarded-for` hop (the first hop is client-spoofable) and returns null instead of a shared `unknown` bucket.
- Pairing fails closed when the limiter is down; requests with no IP share one `pair:noip` bucket (10/min).
- New limits (60s window): kit routes 300/min per IP before auth and 600/min per kit after; bridge-agent token routes 240/min per IP before auth. 429 carries `Retry-After: 60`.
- `source_ref`, `location_ref` and location `label` capped at 128 characters; the agent result body is bounded to 4 KiB and the print-locations body to 16 KiB.
- `job_type` on `POST /api/v1/print-jobs` is limited to `label` or `label_batch`; other values return 400.

### Fixed

- The print-status callback only sends its bearer secret to an `https:` `callback_url` with no embedded credentials; any other stored address is skipped and logged without the secret.
- The print-status callback refuses redirects, so the secret never follows one to an unvetted address.
- Accepting the terms no longer fails when the local acceptance cache write fails; it is logged and ignored.
- A failed write to the legal acceptance cache is logged and ignored, so a vendor who has accepted the current terms is no longer sent to `/legal/accept` when that write fails.

## [0.8.0] - 2026-11-02

### Added

- Operator script `scripts/cleanup-sticker-logos.mjs` removes orphaned sticker logos (unreferenced by any saved design or job snapshot and older than a grace period); dry run by default, `--apply` to delete.
- `create-kit-key` refuses the reserved kit slug `printkit-test` (used by test prints, which never send callbacks). `TEST_PRINT_SOURCE_KIT` is pinned by a test, and the script hardcodes the same value with a comment pointing to it.
- Print test label: every printer row and the setup wizard's connected state can send a sample label through the normal queue, for Star, Feie 4G and bridge printers. A second test within a minute is refused, an offline printer is told it will print when it is back online, and the send is audited as `test_print_sent`. Test labels never notify a calling kit and read as "Test print" in History.
- The Printers page refreshes by itself (`AutoRefresh`) so status and last seen update without a reload.
- Printers page: each booth row now has one action group per printer type (Printer address, Edit SN and KEY, or Open bridge mode) with the rest under More: View setup steps, Design label, Use a different printer and Remove printer. Removing asks first and says what happens to waiting orders.
- Offline printers show a one-line check for their type, with a link to the setup steps. The empty state lists three numbered steps and links to qkit when `NEXT_PUBLIC_QKIT_URL` is set.
- The Overview shows three first-run steps (turn on printing in qkit, pick your printer, print your first label) with done marks until a label has printed. Set `NEXT_PUBLIC_QKIT_URL` to link the first step to qkit; it is optional again (callbacks still ignore it) and is inlined at build time, so set it before building.
- The Overview refreshes itself when you return to the tab and every 30 seconds while it is open, so printer and job status stay current.
- Each booth on the Overview links to its label designer.

### Changed

- printkit is presented as the print companion for qkit booths. The root metadata is noindex/nofollow, `robots.ts` disallows every crawler in every environment, and the guide opens with the qkit framing.
- The sign-in page no longer offers email sign-up; it points new vendors to qkit.
- `@merqo/ui` pinned to v0.36.0.
- An offline Merqo Virtual printer on the Printers page tells the vendor to open the virtual printer page and press Start, instead of the WiFi advice.
- Failed jobs in History explain why in plain words. Reprint asks "Print this label again?" first, ignores a double tap, and names the booth when it succeeds. Jobs without a booth read "Needs a booth".
- Printer picker cards show only how it connects, label width, price and whether it works with an iPad alone, with one info button. Setup, monthly cost and notes are behind a "Details" disclosure.
- The staging sync workflow pushes `staging` with a `merqo-staging-sync` GitHub App token instead of `GITHUB_TOKEN`, so a ruleset can limit pushes to `staging` to that app.
- The cloud printer setup keeps a "Make a new address" button after the address is shown, and asks before retiring the old address.
- Removing a 4G printer also unregisters it from the maker's account (best effort), and the removal audit entry records the booth, type and model.
- The "unrouted jobs" note on the Overview now reads "Needs a booth" and says in plain words that those orders did not print.

### Fixed

- First-run steps only show done when every earlier step is done, so "Print your first label" is no longer ticked while "Pick your printer" is open.
- Setting up the virtual printer shows its own steps (open the virtual printer page, start it for the booth, wait) instead of the Star CloudPRNT and WiFi steps.

## [0.7.0] - 2026-10-31

### Added

- Add a booth-scoped sticker design prototype and non-printing preview. Order printing integration remains unfinished.
- Print live label jobs from the booth's saved sticker design, falling back to the default label when none exists or it cannot render. Long item names and options now wrap, shrink to a minimum size, then truncate with an ellipsis instead of failing the job.
- Let vendors upload and place one PNG or JPEG logo in the sticker designer. Logos live in a private `sticker-logos` bucket, readable only by their owner; writes go through the service role. Logos are not printed yet. Included in migration 0016.
- The designer print preview now draws logos: it sends logo elements with the booth id (`?location=`), and the route loads them only from the signed-in vendor's own folder.
- Print sticker designs on every raster printer: uploaded logos are fitted and dithered to 1-bit (a bad logo is skipped, never fails the job), designs are scaled to the printer label size, `booth_name` falls back to the location name, and the designer notes size mismatches and that Feie printers print the standard label.
- Add atomic bounded label batches with one job and acknowledgement per unit, aggregate order callbacks and idempotent batch retries. Existing single-label integrations remain compatible. Migration 0011 and physical staging acceptance are required.

## [0.6.2] - 2026-10-31

### Fixed

- Bluetooth pairing is refused when the booth is set up for a different printer. Before, a connected B1 could appear as that printer: it was marked online and could claim its jobs.

## [0.6.1] - 2026-10-30

### Changed

- Indexed the foreign keys the Supabase advisor flagged (`admin_audit.admin_id`, `bridge_pairing_codes.printer_id`, `printers (location_id, vendor_id)`, `print_batches.vendor_id`) in migration `0015_fk_indexes.sql`. Apply it on staging, then prod. No code or type changes.

## [0.6.0] - 2026-10-30

### Added

- The Bridge page tells iPhone and iPad users that Bluetooth printing cannot work there (Apple blocks Web Bluetooth in every iOS browser) and offers an Android phone, a computer with Chrome or Edge, or a cloud printer instead. Other browsers without Web Bluetooth, and non-https pages, get their own message. None of them shows a pair button that cannot work.

### Security

- Rate limits on the public Pi pairing route (10 per IP per minute) and on each CloudPRNT printer URL (120 per token per minute), backed by a new `printkit.rate_limits` table and service-role-only `check_rate_limit` (migration `0014`). The limiter fails open.

## [0.5.0] - 2026-10-30

### Added

- Atomic bounded label batches with one job and acknowledgement per unit, aggregate order callbacks and idempotent batch retries (migration `0011_label_batches.sql`). Existing single-label integrations remain compatible. Apply migration 0011 and run physical staging acceptance before relying on batches.
- A digital 40 by 60 mm B1 sample preview on the bridge dashboard and an explicit one-label calibration print.

## [0.4.0] - 2026-10-29

### Added

- `ops_events` (migration `0013_ops_events.sql`): an append-only, service-role-only failure log with no PII columns (`ref` is a print job id, `code` a short machine code). `pg_cron` job `printkit-ops-events-purge` deletes rows older than 30 days, daily.
- `print_failed` is logged whenever a job moves to `failed` (code = its `failure_reason`, or `unknown`). `webhook_rejected` is logged when a Feie callback fails its signature check and names one of printkit's jobs (`signature_invalid` or `public_key_missing`).
- `GET /api/merqo/vendor-activity?email=...` for merqo's admin vendor page, bearer-gated by the new `MERQO_METRICS_SECRET`. Returns printer and job metrics, a triage status, and the last 72 hours of `incidents`/`recent`, including `print_stuck` for jobs queued or sent for over 10 minutes.

### Changed

- `.claude/skill-usage.log` is git-ignored, matching qkit, merqo and loopkit (the skill-usage hook writes it locally on every skill call).

## [0.3.0] - 2026-10-25

### Changed

- printkit has its own colour palette, "Ink and paper", replacing the "Banknote Engrave" theme it shared with paykit. Black-ink primary on receipt-paper background, inverted in dark mode. Process magenta is the one accent, kept to small marks (the wordmark, the icon dot). The warm-grey secondary stays. The `mint` token is now `magenta` / `magenta-text` / `magenta-foreground`, the mint wash behind the page is gone, and `chart-1..5` and `sidebar-*` tokens are defined.
- Favicon and apple-touch icon are a paper "P" on ink with a magenta dot.

### Added

- `globals.contrast.test.ts` asserts WCAG AA for the key token pairs in both themes.

## [0.2.0] - 2026-10-24

### Security

- Nonce-based CSP (`script-src` without `unsafe-inline`) on per-request routes (`/dashboard`, `/auth`, `/login`, `/reset-password`, `/legal/accept`), set in `proxy.ts` from `@merqo/ui/security`. Static pages get the static policy from the same builder. The `@merqo/ui` pin moves to v0.35.0. The login layout forces per-request rendering.
- `X-Robots-Tag: noindex, nofollow` and a disallow-all `robots.txt` on every non-production deployment.
- Duplicate host-only auth cookies are cleared on every request (public paths included) instead of never; printkit had no cleanup before.
- The CSP allows the Vercel toolbar origin outside production. In the nonce policy the toolbar script itself stays blocked (`strict-dynamic` ignores host allow-lists), so turn the toolbar off for preview in Vercel.
- Zod parsing for job ids (both label routes, reprint, assign), booth and catalog ids and cloud-printer credentials (setup actions, virtual printer), the CloudPRNT URL token and job-revision token, the Feie callback fields and the legal-accept redirect. Malformed input is refused before any session or database call.
- The 4 `select("*")` calls (3 on `printers`, 1 on `print_jobs`) now list columns (`src/lib/columns.ts`).
- `no-restricted-imports` keeps the service-role client to `src/lib` and `src/app/api`; every other import states why.

### Added

- CSP e2e spec and a signed-in render smoke (against a small Supabase stand-in, so it sees empty data); CI e2e serves the production build.
- `docs/security/2026-10-24-data-inventory.md`.

## [0.1.2] - 2026-10-24

### Changed

- Lint config now consumes the shared `@merqo/ui/eslint` preset (`@merqo/ui` v0.35.0): comment and directive hygiene, size and complexity limits, and a ban on colour literals in `src`. `eslint-plugin-sonarjs` 4.2.2 and `@eslint-community/eslint-plugin-eslint-comments` 4.8.1 pinned. `eslint.config.test.ts` asserts the key rules resolve to `error`.
- `updatePrintJobStatus`, `resolveSentJob` and the bridge agent's timestamp check split into smaller helpers to meet the complexity and parameter limits. No behaviour change.

## [0.1.1] - 2026-10-24

### Security

- `zod` 3.25.76 to 4.6.6 (GHSA-mrhx-c7xc-m3w5, memory exhaustion on oversized constrained collections). `z.string().uuid()` and `z.string().email()` became `z.uuid()` and `z.email()`; test fixture UUIDs are now RFC-valid because Zod 4 checks the version and variant. An override pins any transitive `zod` below 4.6.6.
- Dev tooling advisories: `vitest` and `@vitest/coverage-v8` to `4.1.12` (`@vitest/mocker` GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp), `vite` pinned as a direct dev dependency at the first patched version of its major (GHSA-587h-7wmj-h5pm and five more), `undici` override raised to `>=7.30.1`, `fast-uri` override raised to `>=4.2.3`. `@supabase/supabase-js` is now an exact pin instead of a caret range.
- `next` and `eslint-config-next` 16.3.8 to 16.4.2. next `>=16.0.0 <=16.4.0` has two critical unauthenticated remote code execution advisories, GHSA-2464-fhr4-w9xw (Image Optimization API with SVG files) and GHSA-673q-mjm6-r5xr (`use cache` functions returning typed arrays), and a high Server Actions denial of service, GHSA-p3m5-59mp-jv5r. They failed the dependency-audit job on every open PR. `pnpm audit --prod --audit-level=high` is clean again.

### Added

- Staging: Vercel `Preview` deployments use the shared staging Supabase project, and the `staging` branch is served at `printkit-staging.merqo.io`. `docs/DEPLOY.md` gains a Staging section (printkit's `Preview` values including `PRINTKIT_PUBLIC_URL`, Deployment Protection off, the staging-first gate for PRs that add a migration) and no longer says printkit has its own Supabase project. New `scripts/staging-migrate.sh` loads migrations into staging with psql (the kits share one migration history table with overlapping version numbers, so `supabase db push` cannot). `supabase/seed/staging-kit-keys.sql` registers qkit's staging key and callback. The `staging sync` workflow keeps `staging` on `main` and triggers the Vercel deploy hook. Full setup: merqo's `docs/STAGING.md`.
- The family footer (`@merqo/ui` `Footer`: wordmark, tagline, copyright, About and legal links) on the dashboard, the Bluetooth guide and a new public `/about` page, replacing the bare "Terms Â· Privacy" line. The dashboard footer sits at the bottom of short pages.
- A branded "Page not found" page and a loading placeholder for dashboard pages, so a stale setup link no longer lands on Next's default 404 and a slow page no longer shows nothing.
- Shared page parts in `src/components/` (`PageHeader`, `Panel`, `Notice`, `Steps`, `TextLink`) so every dashboard page has the same header, containers, callouts, numbered steps and link style.
- The history page says when it is showing only unrouted jobs and offers "Show all jobs".
- A real-browser check (`e2e/dashboard-states.spec.ts`) of the overview's unrouted-jobs note and the dashboard error page, through development-only `/dev/ui-states/` routes that return 404 in production.
- Playwright end-to-end smoke tests (`e2e/`, `pnpm test:e2e`): a public smoke spec and a signed-out auth-guard spec, run in CI as `e2e (public smoke)` against `pnpm dev` with dummy Supabase values. The job name and baseline match qkit, loopkit and merqo, so every kit can require the same check. `@playwright/test` is pinned to `1.61.1`.
- `GET /api/v1/print-locations/status` returns `manage_url`: the printkit page for that location (the picker when it has no printer, its row on the printers list when it has one). A calling kit links to it and no longer needs to know printkit's routes. The row such a link names is outlined on the printers list.
- The printer picker opens with a short note on which printers work with an iPad alone and what a Bluetooth-only printer needs, with a link to the guide. qkit drops its own copy of this advice in its matching change. A picker link that names a booth printkit cannot find no longer opens another booth's picker.
- The print-status callback body carries `source_ref` beside `order_id`, both holding the calling kit's reference. `order_id` will be removed in a later release, once calling kits read `source_ref`.

### Changed (shared UI)

- The public pages (`/about`, the Bluetooth guide) open with `@merqo/ui`'s `LandingNav` (new `SiteNav`) instead of a bare wordmark, and the guide has the shared `BackToTop` button. A dashboard page's way back ("Printers") is the shared `BackButton`, not a text link, like qkit, loopkit, paykit and stockkit. Not adopted: a landing page (`/` redirects to the dashboard; vendors arrive from qkit), `DashboardTour`, `Section`, `StatTile`, `AuditLogTable` (no matching screen).

### Fixed

- Leaving Bridge mode while a printer is paired now asks first. Following a dashboard link, reloading or closing the tab used to drop the Bluetooth connection silently, and orders stopped printing until someone came back and paired again. The browser back button still leaves without asking.
- "Try again" on the site-wide error page (sign-in, guides, every page outside the dashboard) re-fetches the page from the server, matching the dashboard error page. It used to re-render the failed result.
- "Try again" on the dashboard error page now re-fetches the page from the server. It used to re-render the failed result, so an error from the server came straight back.

### Changed

- Pin `@merqo/ui` to commit `7b386558af36a1cbf008a9b4c4073c07ffc105ba` (tag `v0.34.2`). Signing out no longer flashes a "NEXT_REDIRECT" error under the Sign out item: the shared `useAsyncAction` now treats a Next.js `redirect()` as navigation. The bump also brings v0.33.0â€“v0.34.1 (`DataCollectionNotice`, a BackButton styling fix), none of which printkit uses.
- Bridge mode's "Print test" prints one label per press. Tapping it repeatedly used to queue and print one label per tap; the button now reads "Printing testâ€¦" and is disabled until the label is done.
- Every page has its own browser-tab title, named after its heading ("Printers | printkit", "Sign in | printkit"), instead of "Printkit | Vendor Label Printing" on every route. "printkit" stays lowercase.
- The overview's unrouted-jobs note agrees with its count: "1 unrouted print job needs a booth assigned before it can print."
- In the printer picker, each card badge and its "i" button wrap onto the next line together, instead of the button landing alone on a new line.
- Bridge mode notices when the Bluetooth printer drops (switched off, out of range, or taken by another device), says so, and offers Reconnect. While no printer is paired, the booth no longer shows as online on the dashboard; before, Bridge mode being on was enough.
- On a phone, a booth's printer status sits under its name instead of running off the edge of the card.
- Bluetooth printer setup numbers its steps 1, 2, 3 before a helper device is chosen. It used to skip from 1 to 3.
- Bridge mode shows "Try again" after a failed pairing. Before, the only way to retry was to turn Bridge mode off and on.
- The overview no longer shows a fixed "Connected to qkit" card, which was not read from any data. Page titles now match the navigation ("Overview", "History").
- Colour tokens: neutrals take the warm paper hue, muted text and status colours clear 4.5:1, borders are visible, and status colours come from new `success`, `warning` and `info` tokens instead of raw Tailwind colours. The unused `ink` and `flow` tokens and `fade-rise` animation are removed.
- On touch screens, buttons, inputs, selects and filter chips are 40 to 48px tall.
- Internal: the AI harness follows templateCentral 6.0.4. Hook commands no
  longer depend on the shell's current directory, the end-of-turn test run
  is skipped when nothing changed, the guard against skipping git hooks
  closes six gaps and reads the branch of the directory a command runs in
  (so commits from a git worktree are not blocked by the main checkout's
  branch), and the pull-request doc gates fail when the base branch is
  missing. See the dated entry in `AGENTS.md`.
- Pin `@merqo/ui` to commit `9b202ba529dfd8fecbcbb9a2cc9f37efba4bd7d4` (tag `v0.32.3`) with matching build permission. Long info tooltips now wrap inside the screen instead of staying on one line that runs off a phone, and tests that import `@merqo/ui` no longer load about 3,400 Simple Icons modules. No tooltip here was long enough to run off the screen.
- Pin `@merqo/ui` to commit `a8063218e5954bef35242550070606628d79375a` (tag `v0.32.2`) with matching build permission. Every info icon now takes taps through a transparent 44px touch area on touch devices; the icon is drawn as before and nothing moves. Here the printer help icons, drawn at 24px, go from a 24px to a 44px target.
- Drop the leftover `allowBuilds` entry for the previous `@merqo/ui` commit, so build permission names only the pinned source URL.
- Pin `@merqo/ui` to commit `cb9dd39ab56d6bc2030d30edb7474ee8ebf60820` (tag `v0.32.1`) with matching build permission. From this revision, `Section` title tooltips and default-mode `InfoTooltip`s open on a tap as well as on hover and keyboard focus. Nothing changes for vendors here: printer help already opens on a tap.
- Reuse touch-first shared printer help with preserved target sizing and pin its tested immutable UI commit.
- Batch vendor printer summaries, reuse the shared history table and brand mark, and separate connector setup components for clearer ownership.
- Pin shared UI to audited commit `989d934c1cc8d957ff383934debf8ef083b6b6a4` and reuse its identical Google login icon, removing the local duplicate.
- Pin pnpm 11.10.0 and restrict dependency build permissions to the locked shared-UI commit and required native tooling, replacing placeholder permissions.
- The repository moved from the `cljiahao` GitHub account to the `merqo-io` organization. `@merqo/ui` now installs from `github:merqo-io/merqo-ui` at the same tag, with the lockfile and tarball URLs updated to match. The Bluetooth guide and the bridge agent README now clone from the new URL.
- The `secret scan (gitleaks)` CI job runs the pinned gitleaks release binary, verified against the release checksum, instead of `gitleaks-action`. The action is free only for personal-account repos and needs a paid license on organization-owned ones, so every run failed after the move to `merqo-io`. It scans the PR commits, or the pushed range on `main`.
- Bluetooth copy now names every device that can act as the helper: an
  Android phone, a Windows laptop or a Mac (Chrome on any of them), or a
  Raspberry Pi, and states plainly that an iPad or iPhone cannot, by cable
  or Bluetooth. Both facts were confirmed on a real B1 on 2026-09-22. The
  guide, the picker's "Needs a helper device" tip, the B1's catalog note,
  the setup wizard and the Bridge page all say the same thing.

### Fixed

- `/reset-password` only lets someone set a new password within 15 minutes of opening a fresh reset link, on the session that link created. Before, any signed-in session (such as a stall iPad left signed in) could set a new password without the current one. `/auth/callback` now sets a signed, httpOnly recovery-window cookie only after a reset link's code exchange (Supabase's `redirectType: "recovery"`); the page and the new `updatePasswordAction` check it on the server, and a successful update clears it. Anyone else sees "This link has expired".
- Google sign-in from `/login?next=...` returns to printkit. Before, it landed on the merqo site: Supabase honours a `redirectTo` only when it matches an allowed Redirect URL exactly, and the `?next=` on the callback URL made it fall back to the shared project's Site URL. Google sign-in, the sign-up confirmation link and the password reset link now all use the bare `/auth/callback` URL. The return path rides in a ten-minute `printkit_auth_next` cookie, which the callback checks with `safeRedirectPath` and clears. A `?next=` on the callback still works.
- A history link with a malformed, stale or edited `?cursor=` shows the newest jobs (still filtered when `?unrouted=1` is on). Before, it crashed to "Something went wrong".
- A dashboard page that fails now shows its error inside the dashboard, with the navigation, "Try again" and a link back to the overview. Before, the whole page was replaced.
- A signed-out vendor who opens a dashboard link, such as the printer picker for one booth, now lands on that page after signing in. Before, sign-in always ended on the dashboard overview. This works for password sign-in, Google sign-in and the sign-up confirmation link. Only a path on printkit itself is honoured; anything else falls back to the overview. A link to one booth's row (`#booth-<id>`) is kept as well.
- On a phone or tablet, the help icon beside the helper-device buttons on Bluetooth setup no longer takes taps meant for the edge of the "Raspberry Pi" button. Its touch area overlapped that button by about 2px.
- Restore login controls after unexpected authentication failures and display offline printer timestamps in the Singapore timezone.
- Improve small brand-text and input-boundary contrast in both themes while preserving primary button fills and decorative separators.
- Device result handlers return an error when the result could not be saved.
  Agent and CloudPRNT updates recheck location and sent state atomically;
  Feie updates recheck the signed attempt reference and sent state. Failed
  Feie lookups request a retry; stale callbacks remain idempotent.
- Outbound callback lookup failures remain best-effort, canvas bitmaps close
  even when rendering fails, and setup action failures restore the retry UI.

- A NIIMBOT B1 that printed the label but never sent the "job done" packets
  was reported as a failed print (first seen on real hardware, 2026-09-22:
  paper came out, `Timeout waiting response (waited for de, df, dd, d9)`).
  The vendor would have reprinted an order that was already labelled.
  `printLabel` now treats an acknowledgement timeout after the page was sent
  as printed, and still fails on every other error. Closing the job is
  best-effort for the same reason.
- Bridge mode asked for a screen wake lock while its tab was hidden, which
  always throws (`NotAllowedError`). It now waits until the tab is visible.

### Changed

- Printer recommendation now follows what the vendor lives with rather than
  the connector: a printer that works with an iPad alone and costs nothing
  after purchase ranks first, cheapest first; a 4G printer with a data plan
  second; Bluetooth last. Catalog entries gained `monthlyCost`, the rule is
  `recommendationTier` in `src/lib/printer-catalog.ts`, and each picker card
  shows a "Monthly cost" row with an info tip.

### Added

- Feie FP-N20W, the WiFi version of the Feie label printer, on the existing
  Feie driver. It is now the first recommendation: WiFi, no SIM, no monthly
  fee, and a fraction of the Star's price.

### Changed

- The printer picker recommends by friction: standalone WiFi printers
  (`cloud_poll`) first, maker-cloud printers (`vendor_cloud`, where the 4G
  data plan is a running cost) second, Bluetooth printers last. The order is
  one rule in `src/lib/printer-catalog.ts` (`CONNECTOR_RANK`,
  `compareRecommended`), and the "Recommended" badge (`isRecommended`) goes
  to the top tier only, replacing the per-entry `recommended` flag that had
  the Feie 4G printer first. The 4G and "Recommended" explanations and the
  Feie card now say the data plan is a monthly cost.

### Fixed

- Printer connectors, checked against each maker's published protocol:
  - Feie: a printer Feie refused at setup (wrong KEY, already bound to 3
    accounts) was reported as connected, because Feie answers `ret: 0` and
    lists refusals in `data.no`. Now surfaced with a plain reason.
  - Feie: an offline printer on the Asia-Pacific station was reported
    online, because that station answers in Chinese (`ç¦»çº¿ã€‚`).
  - Feie: print jobs never asked Feie to call back (no `backurl`), and the
    callback route verified the wrong signing string and answered JSON
    instead of the literal `SUCCESS`. Callbacks now follow Feie's documented
    format; the sweep's status query remains the fallback.
  - Feie: centred Chinese text was offset, since a Chinese character is
    twice a Latin one's width in font 12.
  - Star CloudPRNT: firmware without job-token support could fetch no job
    at all. A token-less fetch now claims the oldest waiting job and a
    token-less confirmation settles the last sent one.
  - Printer setup could hand a CloudPRNT printer a relative URL when
    `NEXT_PUBLIC_SITE_URL` was unset. `src/lib/site-url.ts` now resolves an
    absolute origin (`PRINTKIT_PUBLIC_URL`, else Vercel's host) and setup
    refuses rather than minting a credential for an unusable address.
  - Raspberry Pi agent: `src/printer.ts` called functions
    `@mmote/niimblue-node` does not export, and the dependency range
    (`^0.1.0`) could not resolve the current 1.x. Rewritten against the
    library's real API (`initClient`, `ImageEncoder`, `printImages`), pinned
    to 1.3.0, with a `tsconfig.json` so `npm run build` works. The installer
    now installs BlueZ and build tools, links the `printkit-bridge` command
    and creates the config directory; the systemd unit grants the
    `CAP_NET_RAW`/`CAP_NET_ADMIN` a raw Bluetooth socket needs.
- The printer catalog tells vendors to buy the mC-Label2 X4 model; the CI
  model has no WiFi without a dongle.
- `next build` failed: Turbopack cannot bundle `@napi-rs/canvas`'s native
  binding. It is now a `serverExternalPackages` entry, and the label fonts
  in `src/assets/fonts/` are added to every API route's file trace, since
  they are read from disk at run time.
- Raspberry Pi agent input checks (CodeQL review on the PR): the printkit
  address must be HTTPS (plain HTTP only to this machine), the agent token
  must match printkit's format (no header injection from a tampered config
  file), and a job id from printkit must be a UUID and is URL-encoded before
  it goes into a path. `createPrinter` JSON-quotes an unknown catalog id in
  its log line so a crafted id cannot forge log entries.
- A late or repeated result report (Star `DELETE`, the Pi agent's
  `result`) could overwrite a job the vendor had since requeued. Both now
  settle only a job that is still `sent`.
- The Bluetooth guide's Raspberry Pi steps pointed at a release download
  that was never published. The guide now installs Node 24 and git, then
  `git clone`s the public repo and runs `bridge-agent/install.sh`.

### Added

- Printer-connectors core (phase 1 of
  `docs/superpowers/specs/2026-09-20-printer-connectors-design.md`), which
  opens printkit up to printers that reach it over the internet by
  themselves, for vendors who cannot keep an Android bridge device next to
  the printer:
  - `printers`, `device_credentials` and `bridge_pairing_codes` tables, four
    new `print_jobs` columns (`driver_ref`, `failure_reason`, `sent_at`,
    `requeued_at`), and the `claim_job` SQL function (migration `0008`).
  - `src/lib/printer-catalog.ts`, the static list of supported printer
    models, what each needs to work, and whether Merqo has tested it on real
    hardware yet.
  - `src/lib/label-layout.ts` and `src/lib/label-raster.ts`: labels are now
    built as a device-independent layout and rasterized to a monochrome PNG
    on the server, with bundled Latin and CJK fonts, so every connector
    prints the same label.
  - `src/lib/connectors/`, the three driver interfaces and their registry.
  - `src/lib/printers.ts` (printer reads plus the shared `last_seen_at`
    health signal) and `src/lib/job-dispatch.ts` (`claimJob`,
    `sweepLocation`, `dispatchJob`).
  - `GET /api/v1/print-locations/status`, so a calling kit can show printer
    status over HTTP instead of subscribing to printkit's realtime channel.
- The `cloud_poll` connector and its first driver, Star CloudPRNT (phase 2):
  `/api/cloudprnt/[token]` serves one URL per printer, handling the
  printer's poll, its job download and its result confirmation. The URL
  token is the whole credential: it is stored only as a hash, the first
  device to present it is bound to the printer, a job is handed out only
  through `claim_job` (so a second fetch of the same job is a 404), and a
  device cannot confirm a job belonging to another printer.
- `src/lib/device-credentials.ts`, which mints, rotates and revokes the
  secret a device presents.
- The `vendor_cloud` connector and its first driver, Feie (phase 3): a 4G
  printer with no WiFi and no helper device now prints by way of the maker's
  own cloud. printkit claims the job first (so nothing is ever sent twice),
  sends the label as Feie tag markup (Feie cannot accept a full-label
  image), and records the maker's job id. Results arrive through the signed
  `POST /api/feie/callback`, or through a status query during the sweep if
  that callback is lost. New server-only env vars: `FEIE_USER`, `FEIE_UKEY`,
  `FEIE_API_BASE`, `FEIE_CALLBACK_PUBLIC_KEY`. A vendor's printer KEY is
  used once at registration and never stored.
- The vendor-facing printer UI (phase 5): a Printers page (one row per booth,
  with its printer and whether it is online), a printer picker with filters
  (works with iPad alone, connection, label width), sorting, and an "i"
  explanation on every badge that opens on tap for iPad users, a setup wizard
  per kind of printer that ends in a live "Connected", and a public Bluetooth
  guide at `/guides/bluetooth-printers` that opens by saying we do not
  recommend that path and then explains it properly anyway. The dashboard nav
  now points at Printers instead of Bridge.
- `GET /api/bridge/jobs/[id]/label` and `GET /api/bridge/sample-label`, the
  rendered label and the setup test print for bridge devices.
- A Raspberry Pi bridge agent (phase 4, part B), for a vendor who owns a
  Bluetooth printer but cannot leave a phone beside it: `bridge-agent/` (a
  small Node program with an installer and a systemd unit) plus its
  endpoints under `/api/v1/bridge-agent/`. The Pi pairs with a single-use
  code that expires in ten minutes, then authenticates with its own device
  token, which reaches exactly one printer. It prints one job at a time,
  reports failures rather than retrying silently, backs off when printkit is
  unreachable, and stops for good once unpaired. No real label has been
  printed from a Pi yet: the upstream Bluetooth library documents Windows
  and macOS, not Linux, so this waits on the hardware gate.
- A dev-only and preview-only virtual printer at
  `/dashboard/dev/virtual-printer`: a printer made of HTML that speaks the
  same exchange against the same endpoint, so the whole print path can be
  proven before buying hardware.

### Changed

- The Bluetooth bridge now works like every other connector (phase 4, part
  A). It no longer draws labels: it downloads the same server-rendered PNG,
  so a Bluetooth printer produces the same label as a cloud printer. Every
  print is preceded by a claim, so a realtime event alone can no longer make
  two bridges print one label, and pairing picks up a job that arrived while
  the bridge was off. Health moved from a realtime presence channel to the
  shared `last_seen_at` heartbeat, which is why the dashboard now shows each
  booth's printer and its state rather than a bridge-only pill. Pairing also
  creates the booth's printer row. The screen wake lock is unchanged in
  behaviour and now lives in its own hook.
- `updatePrintJobStatus` now takes an optional failure reason (`expired`,
  `printer_offline`, `driver_error`, `device_reported_error`) and, when a
  job returns to `queued`, stamps `requeued_at` and clears `sent_at` so its
  expiry window restarts. Requeueing also re-runs dispatch.
- A job that has sat `queued` for more than 30 minutes is failed as
  `expired` instead of printing whenever a printer next comes online, so a
  printer switched on the next morning does not print the previous day's
  labels.
- `reprintJob` now also accepts an already-`printed` job, not just a
  `failed` one â€” a vendor who lost or peeled off a good label had no way to
  print another copy.
- Bumped `@merqo/ui` to `v0.30.0`.

### Fixed

- `/legal/terms` now shows only printkit's own Annex schedule, not every
  sibling kit's, via `@merqo/ui`'s new per-kit `getLegalDocSource`/
  `LegalDocument` scoping. `legal/accept/actions.ts`'s recorded
  `doc_sha256` now hashes that same scoped content.

- `merqoBaseUrl()` (`src/lib/legal-gate.ts`, `src/app/legal/accept/actions.ts`)
  hardcoded its no-env-var fallback to `https://merqo-sg.vercel.app`, a dead
  host: direct curl testing confirmed it 404s on every route including `/`,
  while merqo's real production host, `https://www.merqo.io`, correctly
  serves `/api/merqo/legal-accept` (405), `/api/merqo/legal-status` (401),
  and `/api/merqo/customer-connect-token` (405). `MERQO_BASE_URL` was never
  set as an explicit Vercel env override on any kit, so every kit-to-merqo
  call relying on this fallback has silently been hitting a dead host in
  production. Fixed the literal fallback here; the primary fix is still
  setting `MERQO_BASE_URL` explicitly in Vercel, this is defense-in-depth.
- Bumped `@merqo/ui` to `v0.26.0` and switched `legal-gate.ts`/`legal/accept/
actions.ts` to import `LEGAL_VERSIONS`/`getLegalDocSource`/`isLegalCurrent`
  from its new `@merqo/ui/legal` subpath instead of the package root. Those
  are plain non-React functions, but the root export is bundled under a
  package-wide `"use client"` banner â€” calling them from server code (a
  Server Action, the server-only legal gate) threw "Attempted to call X()
  from the server but X is on the client". The gate's own fail-closed
  try/catch silently swallowed this, redirecting every vendor to
  `/legal/accept` instead of surfacing the real error.

### Security

- Bound streamed pairing, printer-poll and signed callback bodies before parsing; require revision-bound CloudPRNT results and scope administrator membership (migrations 0009â€“0010). SQL and physical-printer validation remain pending.
- Read kit callback secrets through bounded stdin and install the bridge from its lockfile with only named native builds as an unprivileged service user.
- Bumped `next` to `16.3.4` (`eslint-config-next` to match), which pulls
  `sharp` to `0.35.4`. Clears two critical Next.js RCE advisories
  (GHSA-p293-qw3h-jr36, GHSA-2xp9-vwfh-vxw4) and a high `sharp`/libheif
  advisory. `browserslist` was already at a patched version.
- Dropped `output: "standalone"` from `next.config.ts`. printkit deploys
  only to Vercel, which bundles functions itself and does not use the
  standalone output, and under `next` 16.3.x that config also made Vercel's
  build finalizer look for a server trace file it no longer writes there.
- Bumped `vitest` and `@vitest/coverage-v8` to `4.1.11` (from `3.2.6`).
  Clears GHSA-82fw-gwwq-j7x9 (`@vitest/mocker` path traversal / arbitrary
  file read, patched only in `4.1.11`). Also `fast-uri` to `4.1.4` and the
  `qs` override to `>=6.16.0`, clearing four high and two moderate advisories
  reaching in through `@stryker-mutator`. The dependency audit is now clean
  at every level. `src/lib/niimbot-print.test.ts`'s `NiimbotBluetoothClient`
  mock switched from an arrow `mockImplementation` to a `function`
  expression: `vitest` 4 no longer lets an arrow `vi.fn()` be `new`-ed.

### Changed

- `@merqo/ui` bumped to `v0.25.0`: a "â† Back" button on `/legal/terms`
  and `/legal/privacy`, and a pre-lawyer-review legal-wording pass (no em
  dashes, PDPA-accurate rights language, added missing no-warranty/IP
  clauses to the standard Terms). No `/about` page here (printkit has no
  public landing surface â€” a vendor only reaches it from qkit's booth
  settings).
- Dropped the required typed legal-name field from terms/privacy
  acceptance â€” a plain ToS/Privacy clickwrap doesn't need a signatory
  name for evidentiary strength beyond the existing (vendor_email,
  auth_uid, doc_type, doc_version, ip, user_agent, timestamp) record kept
  by merqo. `@merqo/ui` bumped to `v0.24.0` (`TermsAcceptanceCheckbox` no
  longer takes `legalName`/`onLegalNameChange`).

### Added

- Legal-acceptance gate: `/legal/terms` + `/legal/privacy` pages (rendered
  from `@merqo/ui`'s shared content) and the `/legal/accept` interstitial,
  wired into `getVendorSession()` â€” a signed-in vendor whose terms/privacy
  acceptance falls behind `@merqo/ui`'s `LEGAL_VERSIONS` is bounced there
  before reaching any dashboard page. printkit owns no acceptance record
  itself (merqo does); currency is checked via a bearer-authed `GET
/api/merqo/legal-status` call (`src/lib/legal-gate.ts`), cached in the new
  `printkit.legal_check_state` table for 5 minutes, and failing closed on any
  error. Acceptance is recorded via `POST /api/merqo/legal-accept`
  (`src/app/legal/accept/actions.ts`), terms and privacy posted as two
  independent calls. New `MERQO_BASE_URL`/`MERQO_CUSTOMER_SECRET` env vars
  (printkit's first kitâ†’merqo outbound call). The dashboard shell's footer
  now links to Terms/Privacy (`@merqo/ui`'s `LegalFooterLinks`) â€” printkit
  has no public landing page for a marketing footer to live on instead.

### Changed

- `@merqo/ui` bumped to v0.23.0 (from v0.22.1, which added `JobStatusBadge`
  rendering through the shared `StatusBadge` component instead of shadcn's
  `Badge`, with each status mapped onto an existing brand token
  (`secondary`/`flow`/`mint`/`destructive`) instead of the previous
  raw-literal/token mix).

- `@merqo/ui` bumped to v0.23.1 â€” `acceptLegalTerms` now forwards the
  vendor's submitted `legal_name` and their real `ip`/`user_agent` (read
  via `headers()`) in both `legal-accept` POST bodies, matching merqo's
  now-required `legal_name` field.

### Added

- Per-NIIMBOT-model print config (`src/lib/niimbot-model.ts`), replacing the hardcoded `"B1"`/`"top"` literals in `niimbot-print.ts` â€” `niimbluelib` already supports other NIIMBOT models (B18, D110), so this was purely an app-side hardcode. `printLabel` gains an optional `model` param, defaulting to today's only supported model. No behavior change.
- Job-type-keyed render dispatch in the bridge (`src/lib/print-job-renderers.ts`), replacing `bridge-panel.tsx`'s two hardcoded `renderLabelCanvas` calls â€” one entry today (`'label'`), a real seam for a second job type. A job whose type has no renderer is now reported `failed` with a clear log line instead of silently doing nothing.
- `POST /api/v1/print-jobs` accepts an optional `job_type` field, threaded through to `createPrintJob` â€” the DB still only allows `'label'` today, this just decouples the API shape from that constraint ahead of a second job type.
- `kit_api_keys` gains optional `callback_url`/`callback_secret` columns (plaintext, service-role only) so a calling kit's print-status callback is configured per-row instead of hardcoded to qkit's own env vars. New `src/lib/kit-callback.ts` (`notifyKitPrintStatus`) replaces the qkit-only `qkit-client.ts`; `updatePrintJobStatus` now notifies whichever kit created the job, not just qkit. `scripts/create-kit-key.mjs` gains optional trailing `callback_url`/`callback_secret` args to populate them.
- Per-location print routing: a new `print_locations` table lets a vendor pair a separate physical bridge/printer to each of their booths instead of one shared bridge per vendor, closing the multi-simultaneous-location gap in the v0.1 design. New `POST /api/v1/print-locations` registration endpoint; `POST /api/v1/print-jobs` gains an optional `location_ref` field. Presence and job-delivery Realtime channels are now location-scoped. Bridge pairing gains a location picker; the Overview page shows per-location bridge status plus an "unrouted jobs" callout; History gets a location column and a manual location-assign action for unrouted jobs.

### Changed

- Root page (`/`) now redirects to `/dashboard` instead of showing a placeholder â€” printkit has no cold-acquisition funnel, so it needs no marketing landing page.
- Bumped `@merqo/ui` to v0.19.0: the account menu's theme control now sits behind a collapsed "Theme Â· {current}" submenu instead of three always-expanded radio options.
- Trimmed a couple of over-long code comments down to one line each; no behavior change.
- The bridge page (`/dashboard/bridge`) now accepts a `?booth=<id>` search param (matched against a location's `source_ref`) that skips straight to that booth's pairing panel â€” deep-linked from qkit's booth settings "Choose the printer for this booth" link, instead of making the vendor find it in a list.
- "Banknote Engrave" theme's secondary color is now a warm grey instead of steel-blue â€” it read too close to the primary's own teal-green hue at a glance.

## [0.1.0] - 2026-08-21

### Added

- Initial printkit scaffold: seeded from paykit, pruned to a bare Next.js + Supabase harness.
- Auth scaffolding (login, session guard).
- Data model: `print_jobs`, `kit_api_keys`, `admins`/`is_admin`/`admin_audit` with RLS, verified against real Postgres via pgTAP.
- Bearer-secret kit-auth verification helper (`kit-auth.ts`), `create-kit-key.mjs` for minting calling-kit secrets.
