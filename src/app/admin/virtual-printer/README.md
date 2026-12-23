# virtual-printer

## Purpose

A printer made of HTML at `/admin/virtual-printer`, for staff print testing in
every environment. It speaks the same CloudPRNT exchange a real Star printer
does, against the same `/api/cloudprnt/[token]` endpoint, so the whole path
(order placed, job queued, claimed, rendered, confirmed, status reported back
to the calling kit) can be proven without hardware.

Vendors never see it: the printer picker, the setup steps and the offline hint
leave it out. A booth that has it attached looks like any working printer in the
vendor dashboard, under the name "Label printer".

Access is `requireAdmin` in the layout, the page and the action. It attaches
only to the admin's own active booths, never another vendor's: a virtual printer
claims that booth's real labels.

## Contents

- `page.tsx` — server page. Lists the admin's own active booths
  (`listActiveLocations`, which leaves bench booths out) and shows a hint instead
  of the panel when there are none. Tab title "Admin virtual printer".
- `actions.ts` — `startVirtualPrinter(locationId)`. Checks the admin, parses the
  id, requires an active booth on the admin's account (a failed read is reported
  as a failure), refuses a booth with a real printer, records
  `virtual_printer_started` in the activity log (no record, no write), creates or
  reuses the `virtual` printer as "Label printer" (renaming an existing
  "Virtual printer" row), and returns a freshly minted device token.
- Phone layout: the booth select is full width below `sm`; it, Start and Stop are
  at least 44px tall below `md`.
- `virtual-printer-panel.tsx` — the printer itself: polls every 3 seconds,
  downloads the PNG when a job is ready, renders it on screen (large, pixelated,
  newest first, with time and job reference) and confirms it with a success code.
  One poll at a time, so a slow render cannot overlap the next tick. Shows status,
  last poll time and label count, and has a Stop button. Keeps the twenty most
  recent previews and releases their object URLs when dropped or on unmount.
- `ticker.ts` / `tick-worker.ts` — the poll clock. A dedicated Web Worker counts
  the interval because hidden-tab main-thread timers are throttled, which would
  drop the printer offline mid-test. Falls back to `setInterval` without Worker
  support.
- `stored-session.ts` — keeps the device token and booth in `sessionStorage`
  (Zod-validated, try/catch) so a reload resumes; Stop or a rejected token
  clears it.
- `loading.tsx` — route skeleton.
- `page.test.tsx` / `actions.test.ts` — admin refusal, booth ownership, real
  printer refusal, failed audit write and the printer's name.
- `virtual-printer-panel.dom.test.tsx` — idle state, a full job round trip, the
  error path, and a failed poll that does not stop the next one.

Printer health for the `virtual` catalog entry uses a five minute online window
(`printerState` in `src/lib/printers.ts`), so after Stop the booth can still read
as online for up to 5 minutes.

## Connectivity

Calls `/api/cloudprnt/[token]` exactly as a physical printer would. Depends on
`@/lib/admin` (gate and audit), `@/lib/printers` and `@/lib/device-credentials`.

## Parent

[admin](../README.md)
