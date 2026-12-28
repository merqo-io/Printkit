# support

## Purpose

`/admin/support`: every vendor's print problems in one place. Staff can reprint
a failed print job or cancel a waiting one, one at a time, with a reason. Bench
and test jobs never appear. Each print job row and its dialog name the order
number the calling kit sent, or say there is none.

## Contents

- `page.tsx` — calls `requireAdmin()`, then shows one view chosen by `?view=`
  (`failed` by default, `stuck`, `unrouted`, `offline`), optionally narrowed by
  `?vendor=<uuid>` (anything else is a 404).
- `support-list.tsx` — the view links, vendor filter, rows, pager and the
  empty and "could not load" states. From `xl` a row's facts and buttons sit
  side by side.
- `actions.ts` — `reprintJobAction()` and `cancelJobAction()`. Refusals happen
  before any audit row; the write runs through `runAdminAction()`. Both are
  `high` risk, so a reason is required.
- `job-actions.tsx` — the row's button and dialog: reprint on `failed`, cancel
  on `queued`, and on `sent` only the reason there is no button. The reprint
  dialog warns of a duplicate after `device_reported_error` or `driver_error`.
- `actions.test.ts`, `job-actions.dom.test.tsx` — refusals, lost races and
  dialogs.
- `loading.tsx` — the loading skeleton.
- `page.dom.test.tsx` — rows, filter, paging and failure states.

The reads are in `@/lib/admin/support`, the checks and writes in
`@/lib/admin/support-actions`.

## Parent

[admin](../README.md)
