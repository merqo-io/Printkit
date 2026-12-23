# admin

## Purpose

The staff-only portal at `/admin`. It is the frame for print testing: access
gate, second factor, Overview and Activity. Every layout and page calls
`requireAdmin()` (`@/lib/admin/access`) itself, and so must every server action
added here. Non-admins and signed-out visitors get a 404; an admin below `aal2`
goes to `/mfa`. There is no signing in as a vendor.

## Contents

- `layout.tsx` — gates the subtree and renders `AdminFrame` with sign out.
- `admin-frame.tsx` — the shared `AdminShell` with the PrintKit wordmark and the
  Overview and Activity tabs.
- `page.tsx` — Overview: what needs attention, then key numbers with their time
  period (`@/lib/admin/overview`). A failed read shows "Not loaded", never 0.
- `loading.tsx` — Overview's loading skeleton.
- `activity/page.tsx` — read-only `admin_audit` list in the shared
  `AuditLogTable`, filtered by action and Singapore date, with separate "nothing
  yet", "no results" and "could not load" states.
- `activity/activity-pager.tsx` — the shared `DataTablePager`, keeping the
  filters in the URL.
- `activity/loading.tsx` — Activity's loading skeleton.
- `gate.test.ts` — calls every layout and page (this folder and `../mfa`) on its
  own against each denied, below-`aal2` and lookup-error case.
- `layout.dom.test.tsx`, `page.dom.test.tsx`, `activity/page.dom.test.tsx` —
  frame, Overview and Activity rendering and states.
