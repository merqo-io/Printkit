# bench

## Purpose

`/admin/bench`: the signed-in admin's own test booths. Each admin sees and
changes only theirs. Data and rules live in `@/lib/admin/bench`.

## Contents

- `page.tsx` — create form and booth list, side by side from `lg`, with empty
  and load-failed states.
- `bench-booths.tsx` — client create form and booth row: rename in place (focus
  moves into the field and back), and delete behind the shared `AdminActionDialog`.
- `actions.ts` — server actions for create, rename and delete. Each calls
  `requireAdmin()` first, validates its input with Zod, looks the booth up for
  rename and delete, then changes it through `runAdminAction`, which writes the
  audit row before the change.
- `loading.tsx` — list skeleton.
- `page.dom.test.tsx` — page states and interactions.
- `actions.test.ts` — each action against the audit rules: order of the rows,
  failed audit write, denied access and booths that are not the admin's.

## Parent

[admin](../README.md)
