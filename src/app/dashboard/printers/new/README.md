# new

## Purpose

The printer picker: choose a model for a booth from the catalog.

## Contents

- `page.tsx` â€” loads the booth and the catalog (never dev-only entries). With `?location=` it opens that booth or, when the vendor
  has no such active location, no picker at all; without it, the vendor's
  first booth. When the booth has a printer, its card carries a "Current" badge and the picker says it keeps working until a new one is set up.
- `page.tsx` shows `LabelsPlanNotice` under the header when the vendor has no paid plan or event pass; the picker stays usable.
- `page.tsx` renders a `PageHeader` with a way back to Printers, and sets the tab title "Choose a printer".
- `page.dom.test.tsx` â€” the named booth, the no-parameter default, and that
  an unknown booth never opens another booth's picker.
- `printer-picker.tsx` â€” filters (works with iPad alone, connection, label
  width), sort, and cards. A card shows only the essentials (recommended mark, a Label or Receipt badge, iPad-alone or second-device badge, price, how it connects, label width; the label-width filter hides receipt printers) with at most one `InfoButton`, on the iPad badge; setup, monthly cost, testing status and notes sit behind one "Details" disclosure. The default
  sort and the "Recommended" badge come from `compareRecommended` and
  `isRecommended` in the catalog: printers that work with an iPad alone and
  cost nothing more first (cheapest first), 4G printers second, Bluetooth
  last. The recommended card gets a stronger border.
  The "Works with iPad alone" filter starts off so Bluetooth printers are visible. A filter is offered only when it can tell the listed printers apart: no filters or sort for a single entry, the iPad chip only when some entries work alone and others do not, and connection chips only for two or more listed types. Above the filters it shows `PRINTER_CHOICE_ADVICE` (`BLUETOOTH_ONLY_ADVICE` when no entry works alone) and a "Read why" link
  to the guide's `#why` section.
  Cards are `Panel`s. Sort stays a native `<select>` on purpose, so iPadOS opens its own touch picker; it is styled to match the shared select. Filter chips grow to 44px on touch screens, and so does the sort select (`pointer-coarse:h-11`). The iPad badge sits in an `inline-flex` group with its `InfoButton`, so the two wrap as one.
- `printer-picker.tsx` also takes `verifiedOnly`: page.tsx sets it in production so only `hardwareVerified` printers are listed (staging, preview and dev also show untested ones).
- `printer-picker.dom.test.tsx` â€” filtering, sorting, the opening advice,
  the Bluetooth warning, and each badge sharing a group with its `InfoButton`.

The page header (the shared `@merqo/ui` `PageHeader`) links back to Printers; it has no eyebrow, since the back link already says "Printers".

## Parent

[printers](../README.md)

The printer picker takes its primitives and `cn` from `@merqo/ui/primitives`.

## Width

The page column is `PageContainer` width `form`.

When the vendor has no booth with printing turned on, the page shows a shared `EmptyState` whose one action goes back to printers; its text and the header description link to QKit through `safeQkitUrl`, and its text ends with "Signed in as <email>. Use the same account in QKit." when the email is known.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

The page and its `loading.tsx` wrap in `PageContainer` at width `form` from `@merqo/ui`; do not add a `max-w-*` class here (`../../page-width.test.ts` guards it).
