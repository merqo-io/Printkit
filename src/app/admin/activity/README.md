# activity

## Purpose

`/admin/activity`, the read-only trail from `printkit.admin_audit`.

## Contents

- `page.tsx` — calls `requireAdmin()`, then lists who, what, target, when and
  why in the shared `AuditLogTable`, filtered by action and Singapore date, with
  separate "nothing yet", "no results" and "could not load" states.
- `activity-pager.tsx` — the shared `DataTablePager`, keeping the filters in the
  URL.
- `loading.tsx` — the loading skeleton.
- `page.dom.test.tsx` — rows, states, paging and filters.
