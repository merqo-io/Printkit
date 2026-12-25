# printers

## Purpose

Where a vendor chooses a printer for a booth and gets it printing. It is
the main entry point of the dashboard, in place of the old bridge-only
screen, because most vendors now use a printer that needs no bridge at all.

Everything a vendor reads here avoids PrintKit's own vocabulary: no
connector, driver, endpoint or poll. A booth has a printer, and the printer
is online or it is not.

## Contents

- `page.tsx` also shows `LabelsPlanNotice` under the header when the vendor has no paid plan or event pass; it warns only, above the booth list or the empty state.
- `page.tsx` — one row per booth: the printer, whether it is online (from
  the shared `last_seen_at` signal), loaded through one vendor-scoped printer summary query, what kind it is in plain words, and the
  one action that makes sense next. A booth with no printer offers only
  "Choose a printer". A booth with a printer shows its main action (Printer
  address, Edit serial and key, or, for a Bluetooth printer, the inline Connect printer / Disconnect control from the dashboard-wide bridge provider) and a visible Design label button
  (not for `vendor_cloud` receipt printers) and a "Change printer" link to the picker, which removes nothing: the current printer keeps working until the vendor confirms the new one on its setup page (setup steps have one entry point: the main action button, or the "View setup steps" link in the offline hint). Remove printer is a quiet trash icon button (aria-label and tooltip "Remove printer") at the top right of the card header, apart from the status, turning red on hover
  (`printer-actions.tsx`; the confirm is the shared `ConfirmDialog`, Escape or Cancel closes it; focus returns to the header icon, and a failed removal shows its message in the dialog, a successful removal of a Bluetooth printer also disconnects this tab's connection for that booth, and "Make a new address" in cloud setup asks the same way). The card header (`printer-headline.tsx`) puts the booth name with its status beside it and the model, connection type and "still being checked" badge underneath; the card is one header row, then the actions on the left and the "Test this printer" box on the right (stacked below `md`, where the action buttons sit in an even two-column grid and each test button gets its own row). An offline printer also shows
  a one-line check for its type. A dev-only model (the staff virtual printer) gets "Check the printer is on." with no setup-steps link, no "Printer address" button and no "still being checked" badge, because vendors have no setup page for it.
- The "Test this printer" group (an h3 under the booth's h2, split off by a divider rather than a nested card) keeps the tests in one compact row, each button followed by an (i) tooltip (`InfoButton`, copy in `printer-info-copy.ts`) that says what it prints. A label printer gets only "Print test label" (one sample sticker with the saved design). A receipt printer (Feie FP-N80WC) gets only "Print test receipt" (a sample order printed twice, customer receipt and kitchen copy) because it has no stickers. The `virtual` catalog entry gets both. When the printer is offline an (i) beside the heading explains "Tests are available once the printer is back online." and the same sentence sits visually hidden (`sr-only`) so the disabled buttons point at it with `aria-describedby`. On `lg` the card body is one grid so the action buttons and the test buttons share a row. With no booths the page lists three numbered
  steps, linking to QKit (`NEXT_PUBLIC_QKIT_URL`, default `https://qkit.merqo.io`); step 1 adds "Signed in as <email>. Use the same account in QKit." when the email is known.
- `actions.ts` test sends share `@/lib/test-print-send` with the admin virtual printer; the label access check stays here.
- `actions.ts` `sendTestPrint` refuses a second test within 15 seconds and returns `retryAfterSeconds`; the online check uses the printer's catalog id, so the `virtual` entry gets its longer window. A physical printer is online for 150 s after it was last seen (the bridge heartbeat is 60 s), so an offline printer can take up to 150 s to show as offline; the page's auto-refresh runs every 60 s while the tab is visible.
- `actions.ts` `sendTestReceipt` queues a sample order (CJK item, long name, notes, Unpaid) as the customer and kitchen pair through `insertReceiptPair`, sharing the test-print cooldown. The pair is sent through `dispatchJobs`, so on a 4G printer the customer copy goes first and the kitchen copy after it.
- `test-receipt-button.tsx` - the "Print test receipt" button, shown for receipt printers and the `virtual` catalog entry.
- `test-print-button.tsx` - the "Print test label" button on each printer row and the setup wizard's connected state; takes an `offline` prop (from `last_seen_at` health) that disables it with a plain note (or, with `offlineNoteId`, points at the parent's single note); shows sent, queued and error messages inline and disables itself while sending.
- Booths are owned by QKit: the page shows a note and an "Add a booth in QKit" link (`safeQkitUrl`) above the list. printkit never creates or deletes booths; QKit hides one by turning printing off.
- A Bluetooth pair or lost error (`BridgeConnect inRow`) takes its own full-width line above the buttons; the buttons stay in one row.
- Phone layout: the card buttons (Choose a printer, setup, Change printer, test print, test receipt, Connect printer) and the header Remove printer icon are at least 44px tall below `md`.
- `actions.ts` — `removePrinter`: vendor session, Zod-checked booth id, delete
  scoped to the vendor, `admin_audit` entry `printer_removed` (detail: booth,
  type, model). A 4G printer is first unregistered from the maker's account,
  best effort: a failure is logged and the removal still goes ahead. Device
  credentials cascade; queued jobs stay on the booth for the next printer.
  The unregister, delete and audit are `unpairPrinter` in
  `@/lib/replace-printer`, shared with the setup actions that replace a printer.
  `sendTestPrint`: vendor session, Zod-checked booth id, printer looked up by vendor and booth, label access required (a friendly upgrade message otherwise, failing closed if the lookup errors), one test per booth per minute, a `print_jobs` row (payload from `buildTestPrintPayload`: the booth's saved design frozen under the same snapshot key as live orders, with a sample order, or the plain "#TEST" label when none is saved) with `source_kit` `printkit-test` (so no kit callback), dispatched at once for 4G printers, audited as `test_print_sent`.
  Each row carries the id `booth-<location id>` (`locationRowId`), which the
  status API's `manage_url` names so a calling kit's "manage this booth's
  printer" link lands on the right row, which is outlined while it is the
  link's target.
  The tab title is "Printers"; the picker's is "Choose a printer" and setup's is "Set up a printer".
  Each booth is a `Panel` list item; "New model, still being checked" is an outline `Badge`.
- `new/page.tsx` and `new/printer-picker.tsx` — the picker. Cards come from
  the static catalog, filtered by "works with iPad alone" (on by default,
  because that is the recommendation), connection, and the label width a
  stall actually buys; sorted by recommendation (iPad alone with no
  monthly cost first and cheapest first, then 4G printers with a data plan,
  then Bluetooth, from `compareRecommended`), setup effort or price. Each
  card states its monthly cost.
  Every badge carries an `InfoButton`, so a vendor can find out what "4G" or
  "untested" means without leaving the page. A Bluetooth card says it is the
  most setup and links to the guide before the vendor can continue.
  The picker opens with a short note saying which printers work with an
  iPad alone and what a Bluetooth-only printer needs, with a link to the
  guide. A link that names a booth the vendor has no active location for
  shows no picker, never another booth's.
  Calling kits link here instead of repeating that advice.
- `setup/page.tsx`, the connector setup files exported by `setup/setup-wizard.tsx`, and `setup/actions.ts` — one
  wizard per kind of printer, each a short numbered list ending in a live
  wait that turns into "Connected" when the printer first reports in:
  - Cloud printer: mint this booth's private printer address once, copy it,
    paste it into the printer's own settings page.
  - 4G printer: insert a SIM or join WiFi, then type the serial number and key
    off the device. The key is used once to claim the printer and never
    stored.
  - Bluetooth printer: choose Android (continue on the Connect a Bluetooth printer page) or Raspberry
    Pi (show a single-use pairing code), after a banner that says this is
    not recommended.

  Every action re-derives that the booth belongs to the caller, and refuses
  a booth that already has a different printer rather than silently
  re-pointing it.

## Connectivity

Reads `@/lib/printer-catalog`, `@/lib/printers` and `@/lib/printer-info-copy`;
writes through `@/lib/device-credentials`, `@/lib/bridge-pairing` and the
vendor-cloud driver. Links out to `/guides/bluetooth-printers` and
`/dashboard/bridge`.

## Parent

[dashboard](../README.md)

`designer/` is an unfinished booth-scoped sticker editor candidate; saved templates are not yet used by order printing.

The Printers list header has no eyebrow (it would repeat the title); its child pages (designer, new, setup, and bridge) have none either.

When label access is denied, `sendTestPrint` also returns `upgradeUrl` (the merqo dashboard) and `TestPrintButton` renders the message with a real upgrade link. The `error` text is unchanged.

Printer pages and actions take `Button`, `Badge` and `cn` from `@merqo/ui/primitives`.

The Upgrade link uses `merqoUpgradeUrl` from `@/lib/upgrade-url`.

`loading.tsx` is the route's skeleton, built from the shared `Skeleton` and `ListSkeleton`, using the page's uncapped column so the layout does not jump when data arrives; the shared skeleton pulses only when motion is allowed.

## Width

The list page column is `PageContainer` width `full`: uncapped, filling the layout, like the Overview.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

Design label is hidden for `vendor_cloud` (receipt) printers. The offline hint comes from the shared `PrinterOfflineHint` in `src/components`, which Overview also uses (the Bluetooth line covers a Chrome device and a Raspberry Pi). `PrinterActions` no longer takes a `boothRef`. Its link has a phone-sized tap area.

The page and its `loading.tsx` wrap in `PageContainer` at width `full` from `@merqo/ui`; do not add a `max-w-*` class here (`../../page-width.test.ts` guards it).
