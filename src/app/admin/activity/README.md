# activity

## Purpose

`/admin/activity`, the read-only trail from `printkit.admin_audit`.

## Contents

- `page.tsx` — calls `requireAdmin()`, then renders the shared
  `AdminActivityPage`: filters by action (current capabilities and the legacy
  names in `@/lib/admin/manifest`) and Singapore date, paging, and the empty and
  "could not load" states. `?vendor=<id>` narrows the log to one vendor.
- `loading.tsx` — the shared Activity skeleton.
- `page.dom.test.tsx` — rows, filters, paging and states.

## Parent

[admin](../README.md)
