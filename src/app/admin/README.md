# admin

## Purpose

The staff-only portal at `/admin`. It is the frame for print testing: access
gate, second factor, Overview and Activity. Every layout, page and server action
calls `requireAdmin()` (`@/lib/admin/access`) or the `runAdminAction` runner
(`@/lib/admin/runner`) before anything else, which the `merqoAdminAccess` ESLint
rule enforces. Non-admins and signed-out visitors get a 404; an admin below `aal2`
goes to `/mfa`. There is no signing in as a vendor.

## Contents

- `layout.tsx` — gates the subtree and renders `AdminFrame` with sign out.
- `admin-frame.tsx` — the shared `AdminShell` with the PrintKit wordmark and the
  Overview, Bench booths, Virtual printer and Activity tabs. Each page renders
  its own `<main>`, so the frame adds none.
- `admin-main.tsx` — the `<main>` for the pages and loading states that no
  shared template wraps.
- `page.tsx` — Overview: what needs attention, then key numbers with their time
  period (`@/lib/admin/overview`). A failed read shows "Not loaded", never 0.
- `loading.tsx` — Overview's loading skeleton.
- `bench/` — the admin's test booths; see its own README.
- `virtual-printer/` — a browser printer for testing on the admin's own and showcase booths; see its own README.
- `activity/` — the read-only audit list; see its own README.
- `gate.test.ts` — calls every layout, page and server action (this folder and
  `../mfa`) on its own against each denied, below-`aal2` and lookup-error case, and checks that
  page titles are gated (which is why they are not in `page-titles.test.ts`).
- `layout.dom.test.tsx`, `page.dom.test.tsx` — frame and Overview rendering and
  states.
- `main.dom.test.tsx` — exactly one `<main>` on every page and loading state.
