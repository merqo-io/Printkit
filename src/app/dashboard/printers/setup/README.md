# setup

## Purpose

The setup wizard for the chosen printer, one flow per kind of printer.

## Contents

- `page.tsx` — resolves the booth and catalog entry, and renders a `PageHeader` with a way back to Printers. The tab title is a static "Set up a printer"; the heading is "Set up the" plus `catalogName(entry)`. An unknown booth or model goes to the root `not-found.tsx`.
- `setup-wizard.tsx` — compatibility exports for the connector components.
- `setup-step.tsx` — re-exports `Step`/`Steps` from `@/components/steps` and owns `WaitingForPrinter`, the printer-state poll with teardown, which stops once the printer is online (announced as `role="status"`, success in `success-text`). Once connected it also shows the shared "Print test label" button from `../test-print-button.tsx`.
- In `bridge-setup.tsx` the help icon after the helper-device buttons sits 4px
  further right (`ml-1`): its 44px touch area reaches 10px past the 24px icon,
  and the row's 8px gap alone let it cover the last button's edge.
- `cloud-poll-setup.tsx` also keeps a "Make a new address" button after the
  address is shown. It asks first, because the old address stops working at
  once, and the prompt takes focus and returns it on Escape or cancel.
- `page.tsx` reads whether the booth's cloud printer already has an address
  (`hasDeviceCredential`) and passes `addressMade` to `CloudPollSetup`. The
  address is stored hashed, so that state says "Your printer is set up" with
  no Create button and only the confirmed, warning-styled "Make a new
  address". An unknown or inactive booth redirects to `/dashboard/printers/new`.
- `WaitingForPrinter` shows "Back to printers" and "Design label" once connected;
  `canDesign={false}` (Feie) hides the design link.
- `cloud-poll-setup.tsx` shows three steps of its own for the `virtual`
  catalog entry (open the virtual printer page, start it for the booth, wait).
  That page mints the token, so no address is made here.
- `actions.ts` refusals for a booth that already has a different printer now
  point to More on the Printers row, where it can be removed.
- `cloud-poll-setup.tsx`, `vendor-cloud-setup.tsx`, `bridge-setup.tsx` — cloud printer (copy its private address), 4G
  printer (SN and KEY), Bluetooth (a Chrome helper device: an Android
  phone, a Windows laptop or a Mac, never an iPad, or a Raspberry Pi
  pairing code), each ending in a live wait for the printer's first check-in.
  The Bluetooth flow opens with a warning `WarningNotice`. Until a helper device is chosen, its step 2 says to choose one, so the steps read 1, 2, 3 rather than skipping to 3.
- `actions.ts` — the server actions behind each step. Each re-checks the
  booth belongs to the caller. The printer address needs an absolute
  origin (`@/lib/site-url`), and setup refuses rather than hand out a
  relative one. A maker refusal is logged, not shown; the user sees the shared
  `SETUP_FAILED` text from `messages.ts` (a plain module, since a "use server"
  file may only export async functions).
  In production (`VERCEL_ENV`), `printerFor` rejects `devOnly` and not-yet-hardware-verified catalog entries, so a hand-made catalog id cannot skip the picker.

## Parent

[printers](../README.md)

Wizard regressions cover pending actions, pairing failure and safe retry behavior. Pairing uses an expiring opaque code and does not expose a standing device credential.

Every setup action parses its booth id, catalog id and cloud-printer credentials with a Zod schema first.

The page header (the shared `@merqo/ui` `PageHeader`) sets the "Printers" eyebrow and links back to Printers.

The virtual printer step links to `/dashboard/printers/virtual`.

`bridge-setup.tsx` names the Bluetooth page "Connect a Bluetooth printer" and tells the vendor to press Connect printer (the one control that replaced the old Printing switch and Pair button) on the device in the booth.

The setup forms take `Button`, `Input`, `Label` and `cn` from `@merqo/ui/primitives`.

The setup forms import `useAsyncAction` from `@merqo/ui`.

The cloud printer address copy button is `@merqo/ui`'s `CopyButton`.

`loading.tsx` is the route's skeleton, using the page's `PageContainer` width `form` so the layout does not jump when data arrives; it pulses only when motion is allowed.

`readPrinterState` passes the printer's `catalog_id` to `printerState`, so a virtual printer shows online for its longer 5 minute window while the wizard waits.

The CloudPRNT step explains the term in plain words, and an unknown model, a missing model or a booth the vendor does not own all end in `notFound()` (covered by `page.dom.test.tsx`).

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

`BridgeSetup` (Raspberry Pi) offers "Show a new code" once a pairing code is shown, reusing `createBridgePairingCode`, and links to the Raspberry Pi section (`#pi`) of the Bluetooth guide.

The page and its `loading.tsx` wrap in `PageContainer` at width `form` from `@merqo/ui`; do not add a `max-w-*` class here (`../../page-width.test.ts` guards it).

Making a new printer address also clears the hardware the old one was bound
to, so a replacement printer can connect.
