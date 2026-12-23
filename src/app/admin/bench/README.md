# bench

## Purpose

`/admin/bench`: the signed-in admin's own test booths. Each admin sees and
changes only theirs. Data and rules live in `@/lib/admin/bench`.

## Contents

- `page.tsx` — create form and booth list, with empty and load-failed states.
- `bench-booths.tsx` — client create form and booth row: rename in place (focus
  moves into the field and back), and delete behind a confirm dialog.
- `actions.ts` — server actions for create, rename and delete. Each calls
  `requireAdmin()` first, then validates its input with Zod.
- `loading.tsx` — list skeleton.
- `page.dom.test.tsx` — page states and interactions.
- `actions.test.ts` — input validation and owner passing.

## Parent

[admin](../README.md)
