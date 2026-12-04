# guides

## Purpose

Public help pages, outside `/dashboard` so support, QKit and a printer's own
setup screen can link straight to them without a vendor having to be signed
in first.

## Contents

- `page.tsx` + `page.dom.test.tsx` — the `/guides` index (shared nav, `PageHeader`, one card per guide, footer); it used to 404.
- `bluetooth-printers/page.tsx` — the Bluetooth setup guide. It opens by
  saying merqo does not recommend this path and why, because the honest
  warning is the most useful thing on the page for a vendor still choosing a
  printer. Then: why a Bluetooth printer needs a second device at all, the
  Android phone steps (including turning Battery Saver off, which PrintKit
  cannot override), the Raspberry Pi steps with the real commands, and
  troubleshooting written as the symptoms a vendor actually sees rather than
  error codes.

This is the one Read-mode surface in PrintKit: it is prose, sized for
comprehension, not a dashboard screen.

## Parent

[app](../README.md)

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

The index also holds a "Words we use" glossary (`#glossary`): booth, printer, label and order in plain words for stall vendors. The Bluetooth guide links to it.
