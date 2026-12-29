# admin

## Purpose

The staff-only portal at `/admin`. It is the frame for print testing: access
gate, second factor, Overview and Activity. Every layout, page and server action
calls `requireAdmin()` (`@/lib/admin/access`) or the `runAdminAction` runner
(`@/lib/admin/runner`) before anything else, which the `merqoAdminAccess` ESLint
rule enforces. Non-admins and signed-out visitors get a 404; an admin below `aal2`
goes to `/mfa`. There is no signing in as a vendor.

## Contents

- `layout.tsx` — gates the subtree and renders `AdminFrame` with the hub link,
  the signed-in email and sign out.
- `admin-frame.tsx` — the shared `AdminShell` with the PrintKit wordmark and
  `ADMIN_TABS`, built from the manifest: Overview, Vendors, Support,
  Bench booths, Virtual printer and Activity. Each page renders its own `<main>`, so the
  frame adds none.
- `admin-main.tsx` — the `<main>` for the pages and loading states that no
  shared template wraps, at the width the templates use.
- `page.tsx` — Overview, on the shared `AdminOverview` template. Needs attention
  has a row per kind of job problem, naming up to three of the vendors behind it
  and linking to its Support view. A last row counts the vendors whose status is
  stuck (no booth or no printer), names up to three with why, and links to the
  list filtered to them. Then key numbers with their time period
  (vendors with their plans, jobs received and printed, printers offline), the
  newest audit rows, and vendor counts linking to the list: needs attention,
  stuck and all vendors. Healthy, quiet and new are left out, as counting them
  means reading two weeks of jobs on every load.
  A failed read shows "Not loaded" or an alert, never 0 or an all clear.
- `loading.tsx` — the shared Overview skeleton.
- `vendors/` — the read-only vendor list and vendor page; see its own README.
- `support/` — every vendor's failed, stuck and unrouted print jobs and offline
  printers, with staff reprint and cancel; see its own README.
- `bench/` — the admin's test booths; see its own README.
- `virtual-printer/` — a browser printer and test sends on the admin's bench, own and showcase booths; see its own README.
- `activity/` — the read-only audit list; see its own README.
- `contract.test.ts` — checks the portal against the shared admin standard.
- `gate.test.ts` — calls every layout, page and server action (this folder and
  `../mfa`) on its own against each denied, below-`aal2` and lookup-error case, and checks that
  page titles are gated (which is why they are not in `page-titles.test.ts`).
- `layout.dom.test.tsx`, `page.dom.test.tsx` — frame and Overview rendering and
  states.
- `main.dom.test.tsx` — exactly one `<main>` on every page and loading state.
