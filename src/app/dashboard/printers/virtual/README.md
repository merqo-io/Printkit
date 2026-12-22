# virtual

## Purpose

A printer made of HTML, for development and preview, and for platform admins on production. It speaks the
same CloudPRNT exchange a real Star printer does, against the same
`/api/cloudprnt/[token]` endpoint, so the whole path (order placed, job
queued, claimed, rendered, confirmed, status reported back to the calling
kit) can be proven before any hardware is bought.

It is not in the dashboard navigation (the cloud-poll setup steps link to it), and on
`VERCEL_ENV === "production"` the page returns 404 and the action is
refused unless the caller is a platform admin (`isPlatformAdmin`, a
`printkit.admins` row; fails closed). Booth ownership and the real-printer
refusal still apply to admins.

## Contents

- `page.tsx` — server page. Blocks non-admins in production, renders the shared `@merqo/ui` `PageHeader` (eyebrow "Printers", back link to Printers), loads the vendor's active
  locations, and explains what the page is. Shows a hint instead of the
  panel when the vendor has no printing-enabled booth. Tab title "Virtual printer".
- `actions.ts` — `startVirtualPrinter(locationId)`. Refuses non-admins in production,
  verifies the booth belongs to the caller, refuses a booth that already
  has a real printer, creates (or reuses) a `virtual` catalog printer for
  it, and returns a freshly minted device token.
- Phone layout: the booth select is full width below `sm`, and Start and Stop are at least 44px tall below `md`.
- `virtual-printer-panel.tsx` — the printer itself: polls every 3 seconds,
  downloads the PNG when a job is ready, renders it on screen (large,
  pixelated, newest first, with time and job reference) and confirms
  it with a success code. One poll at a time, so a slow render cannot
  overlap the next tick. Shows status, last poll time and label count, and
  has a Stop button.
- `ticker.ts` / `tick-worker.ts` — the poll clock. A dedicated Web Worker
  counts the interval because hidden-tab main-thread timers are throttled
  (to once a minute after about five minutes), which would drop the printer
  offline mid-demo. Falls back to `setInterval` without Worker support.
- `stored-session.ts` — keeps the device token and booth in `sessionStorage`
  (Zod-validated, try/catch) so a reload resumes; Stop or a rejected token
  clears it.
- `loading.tsx` — route skeleton.
- Printer health for the `virtual` catalog entry uses a five minute online
  window (`printerState` in `src/lib/printers.ts`); real connectors keep 60s.
  Its pending label uses the ellipsis character ("Starting…"), matching every other pending button.
- `page.test.tsx` / `actions.test.ts` — production gate: non-admin refused, admin allowed, non-production unchanged.
- `virtual-printer-panel.dom.test.tsx` — idle state, a full job round trip
  (poll, fetch, render, confirm), the error path, and a failed poll that is
  logged without stopping the next one.

## Connectivity

Calls `/api/cloudprnt/[token]` exactly as a physical printer would. Depends
on `@/lib/printers` (printer creation) and `@/lib/device-credentials`
(token minting).

## Parent

[printers](../README.md)

Preview history keeps only the most recent twenty labels. Discarded previews
and all previews on unmount release their object URLs. A download finishing
after unmount creates no preview and sends no success acknowledgement. Start
failures reset the busy state and show a retry message.

`startVirtualPrinter` parses the booth id as a UUID first.

The page moved here from `/dashboard/dev/virtual-printer`; `next.config.ts` redirects the old path permanently (query string kept).

The virtual printer panel takes its primitives and `cn` from `@merqo/ui/primitives`.

## Width

The page column is `PageContainer` width `form`.

After Stop the printer can still read as online on the dashboard for up to 5 minutes, the length of the virtual printer's online window.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

The page and its `loading.tsx` wrap in `PageContainer` at width `form` from `@merqo/ui`; do not add a `max-w-*` class here (`../../page-width.test.ts` guards it).
