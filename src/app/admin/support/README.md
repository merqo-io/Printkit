# support

## Purpose

`/admin/support`: every vendor's print problems in one place, read only. Bench
and test jobs never appear.

## Contents

- `page.tsx` — calls `requireAdmin()`, then shows one view chosen by `?view=`
  (`failed` by default, `stuck`, `unrouted`, `offline`), optionally narrowed by
  `?vendor=<uuid>` (anything else is a 404).
- `support-list.tsx` — the view links, vendor filter, rows, pager and the
  empty and "could not load" states.
- `loading.tsx` — the loading skeleton.
- `page.dom.test.tsx` — rows, filter, paging and failure states.

The reads are in `@/lib/admin/support`.

## Parent

[admin](../README.md)
