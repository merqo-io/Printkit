# setup

## Purpose

The setup wizard for the chosen printer, one flow per kind of printer.

## Contents

- `page.tsx` — resolves the booth and catalog entry, and renders a `PageHeader` with a way back to Printers. The tab title is a static "Set up a printer"; the heading is "Set up the" plus `catalogName(entry)`. An unknown booth or model goes to the root `not-found.tsx`.
- `setup-wizard.tsx` — compatibility exports for the connector components.
- `setup-step.tsx` — re-exports `Step`/`Steps` from `@/components/steps` and owns `WaitingForPrinter`, the printer-state poll with teardown, which stops once the printer is online. While this tab holds a Bluetooth printer (paused included), each read first confirms the session and terms, so a redirect cannot drop the connection; an unconfirmed one counts as a failed read. One `LiveRegion` carries the state sentence (waiting, "Could not check the printer" after 3 failed reads in a row, or connected); after 2 minutes a "Still not connected" notice with advice for the connector appears outside it while polling continues. The cloud page starts that timer only once an address exists. Feie printers never check in, so their setup does not use it: it says to print a test label from Printers. Once connected it also shows the shared "Print test label" button from `../test-print-button.tsx`.
- In `bridge-setup.tsx` the help icon after the helper-device buttons sits 4px
  further right (`ml-1`): its 44px touch area reaches 10px past the 24px icon,
  and the row's 8px gap alone let it cover the last button's edge.
- `cloud-poll-setup.tsx` also keeps a "Make a new address" button after the
  address is shown. It asks first with `ConfirmDialog`, because the old address
  stops working at once; a failure stays in the dialog. A new address remounts
  `WaitingForPrinter` (`key={url}`) so the wait starts over.
- `page.tsx` passes `cloudState` to `CloudPollSetup`: `seen` (the booth's cloud
  printer has an address and `last_seen_at`; shows when it was last seen),
  `address_made` (an address, never used; "Not connected yet") or `none`. Once the wait reads online, `CloudPollSetup` shows the `seen` state. An
  address is stored hashed, so the first two have no Create button, only the
  confirmed, warning-styled "Make a new address". An unknown or inactive booth
  redirects to `/dashboard/printers/new`.
- `WaitingForPrinter` shows "Back to printers" and "Design label" once connected;
  Feie setup shows neither.
- `page.tsx` shows `LabelsPlanNotice` under the header when the vendor has no paid plan or event pass; setup stays usable.
- A `devOnly` catalog entry has no setup page (`page.tsx` returns 404).
- **Replacing a printer.** When the booth's printer is another model,
  `page.tsx` passes `replacing` and the committing button asks first
  (`replace-confirm.tsx`). The actions take the confirmed printer's id as
  `replacePrinterId`; without it they refuse, and if the booth's printer is no
  longer that id they delete nothing. Every check runs before the delete, a
  Feie printer is registered with the maker before the old row goes, and the
  old serial is freed only after the delete. `removed: true` on a failure means
  the old printer is gone, so the retry asks nothing. While a replacement is
  unconfirmed the connection wait is hidden, as it would report the old
  printer.
  When two requests replace at once, the one that deletes no row is told the
  printer changed and saves nothing, and leaves its Feie claim in place
  because the other request may be saving that serial. A replacement frees the
  old serial only when no other row holds it.
- Adding another unit of the same Feie model frees the old serial after the
  new one is saved, unless a printer row still holds it.
- Cancelling a replace dialog returns focus to the button that opened it.
- A replacement by Bluetooth connects on this page (`BridgeConnect` with
  `replacing`), because the link to the Bluetooth page cannot carry the
  confirmation. The row is replaced only once a device is connected.
- `cloud-poll-setup.tsx`, `vendor-cloud-setup.tsx`, `bridge-setup.tsx` — cloud printer (copy its private address), 4G
  printer (SN and KEY), Bluetooth (a Chrome helper device: an Android
  phone, a Windows laptop or a Mac, never an iPad, or a Raspberry Pi
  pairing code), the first and last ending in a live wait for the printer's first check-in.
  The Bluetooth flow opens with a warning `WarningNotice`. Until a helper device is chosen, its step 2 says to choose one, so the steps read 1, 2, 3 rather than skipping to 3.
- `actions.ts` — the server actions behind each step. Each re-checks the
  booth belongs to the caller. The printer address needs an absolute
  origin (`@/lib/site-url`), and setup refuses rather than hand out a
  relative one. A Feie failure shows inline in the form and says either that
  the serial number and key were not accepted or that Feie could not be
  reached; the maker's reason is logged with the key removed. A printer row
  that call created is deleted again if it still has no serial (an existing one
  is kept), and a failed save also unregisters the serial, unless some printer
  row holds it or that cannot be checked. Other failures
  use `SETUP_FAILED` from `messages.ts` (a plain module, since a "use server"
  file may only export async functions).
  `printerFor` rejects `devOnly` catalog entries everywhere and not-yet-hardware-verified ones in production (`VERCEL_ENV`), so a hand-made catalog id cannot skip the picker.

## Parent

[printers](../README.md)

Wizard regressions cover pending actions, pairing failure and safe retry behavior. Pairing uses an expiring opaque code and does not expose a standing device credential.

Every setup action parses its booth id, catalog id and cloud-printer credentials with a Zod schema first.

The page header (the shared `@merqo/ui` `PageHeader`) sets the "Printers" eyebrow and links back to Printers.

`bridge-setup.tsx` names the Bluetooth page "Connect a Bluetooth printer" and tells the vendor to press Connect printer (the one control that replaced the old Printing switch and Pair button) on the device in the booth.

The setup forms take `Button`, `Input`, `Label` and `cn` from `@merqo/ui/primitives`.

The setup forms import `useAsyncAction` from `@merqo/ui`.

The cloud printer address copy button is `@merqo/ui`'s `CopyButton`.

`loading.tsx` is the route's skeleton, using the page's `PageContainer` width `form` so the layout does not jump when data arrives; it pulses only when motion is allowed.

The CloudPRNT step explains the term in plain words, and an unknown model, a missing model or a booth the vendor does not own all end in `notFound()` (covered by `page.dom.test.tsx`).

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

`BridgeSetup` (Raspberry Pi) offers "Show a new code" once a pairing code is shown, reusing `createBridgePairingCode`, and links to the Raspberry Pi section (`#pi`) of the Bluetooth guide.

The page and its `loading.tsx` wrap in `PageContainer` at width `form` from `@merqo/ui`; do not add a `max-w-*` class here (`../../page-width.test.ts` guards it).

Making a new printer address also clears the hardware the old one was bound
to, so a replacement printer can connect, and its `last_seen_at`, so the old
printer's check-in does not read as the new address being connected.
