# vendors

## Purpose

`/admin/vendors` and `/admin/vendors/[id]`: read-only views of PrintKit's
vendors for staff. Nothing here changes data; plans change only in the hub.

## Contents

- `page.tsx` — calls `requireAdmin()`, then renders the shared
  `AdminVendorList`: search by email, status filter, 25 a page, most urgent
  first, with why a vendor needs a look, plan, booths, printers and jobs in the
  last 14 days.
- `plan-names.ts` — the plan words shared by the list and the vendor page.
- `loading.tsx` — the shared list skeleton.
- `[id]/` — the vendor page; see its own README.
- `page.dom.test.tsx` — rows and the "could not load" state.

Who counts as a vendor and how status is worked out: `@/lib/admin`.

## Parent

[admin](../README.md)
