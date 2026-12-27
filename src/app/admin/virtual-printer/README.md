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

Staff can also send a sample label or receipt to one of their own bench booths
from here. No plan is needed, and bench jobs stay out of every vendor, hub,
failure-log and kit-callback view.

Access is `requireAdmin` in the layout, the page and the actions. It attaches
only to active booths of the admin or of a showcase account, never any other
vendor's: a virtual printer claims that booth's real labels. The action checks
this on every start.

## Showcase accounts

A row in `printkit.showcase_vendors` (migration `0024`) lets staff use the
virtual printer on that account's booths, for the owner's demo vendor. App code
can only read the table; the owner lists an account in the Supabase SQL editor:

```sql
insert into printkit.showcase_vendors (vendor_id, label)
select id, '<label>' from auth.users where email = '<account email>';
```

Delisting (`delete from printkit.showcase_vendors where vendor_id = '<id>';`)
stops new starts only. A running printer keeps its token until it is removed on
that vendor's Printers page. Bench booths of a showcase account are left out.
Before the migration has been run, there are simply no showcase accounts.

## Contents

- `page.tsx` — server page. Lists the admin's bench booths first (so the default
  choice cannot claim real labels), then the admin's own active booths, then one
  group per showcase account (`listActiveLocations`, which leaves bench booths
  out). Points at `/admin/bench` when there is no booth at all, and shows a
  notice when bench or showcase booths could not be read. Tab title "Admin
  virtual printer".
- `actions.ts` — `startVirtualPrinter(locationId)`. Checks the admin, parses the
  id, requires an active booth of the admin or of a showcase account (a failed
  read is reported as a failure; every refusal reads the same), refuses a booth
  with a real printer, runs as
  `printkit.virtual_printer.start` with the booth's vendor in the activity log
  (no record, no write; the token is never logged), creates or reuses the `virtual` printer as "Label printer" (renaming an existing
  "Virtual printer" row), and returns a freshly minted device token.
  `sendBenchTestPrint(locationId, "label" | "receipt")` accepts only an active
  bench booth of the admin (every other booth gets the same refusal), requires a
  printer and applies the 15 second cooldown, then sends through
  `@/lib/test-print-send` as `printkit.test_print.send`. Jobs carry
  `printkit-bench`. A refused send writes no audit row, and no record means no
  job.
- `virtual-printer-panel.tsx` — the printer itself: polls every 3 seconds,
  downloads the PNG when a job is ready, renders it on screen (large, pixelated,
  newest first, two across from `lg`, with time and job reference) and confirms it with a success code.
  One poll at a time, so a slow render cannot overlap the next tick. Shows status,
  last poll time and label count, and has a Stop button. Groups the booth select
  by account when bench or showcase booths are listed and warns when a showcase
  one is selected. A bench booth also gets "Send test label" and "Send test
  receipt", enabled only while the printer runs and no send is in flight. Keeps the twenty most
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
  printer refusal, failed audit write, the printer's name, group order and the
  bench test sends.
- `virtual-printer-panel.dom.test.tsx` — idle state, a full job round trip, the
  error path, a failed poll that does not stop the next one and the bench test
  buttons.

On a phone the booth select is full width below `sm`; it and the buttons are at
least 44px tall below `md`.

Printer health for the `virtual` catalog entry uses a five minute online window
(`printerState` in `src/lib/printers.ts`), so after Stop the booth can still read
as online for up to 5 minutes.

## Connectivity

Calls `/api/cloudprnt/[token]` exactly as a physical printer would. Depends on
`@/lib/admin` (gate, bench booths and action runner), `@/lib/printers`,
`@/lib/device-credentials` and `@/lib/test-print-send`.

## Parent

[admin](../README.md)
