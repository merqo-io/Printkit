# about

## Purpose

The public `/about` page the shared footer's "About" link points at. It
renders `@merqo/ui`'s `AboutMerqo` (the family's shared merqo story) for
PrintKit, the same way QKit and LoopKit do, so that link never lands on the
404 page.

## Contents

- `page.tsx` â€” `AboutPage`: `SiteNav` (shared `LandingNav`, with Dashboard and the account menu when signed in, resolved by `getNavUser()`), `AboutMerqo kitName="printkit"`
  with a "See which printers work" link to `/guides` and a "Read the Bluetooth printer guide" text link to the public
  `/guides/bluetooth-printers` (a signed-out visitor is not sent into the
  dashboard), and `SiteFooter`
  with the sign-in link shown. Its tab title is "About".
- `page.dom.test.tsx` â€” renders the real `AboutMerqo` copy: it names PrintKit, the call to action links to the public printer guide, and it has no `$`, em dash or banned words.

The Bluetooth printer guide link is at least 44px tall (`min-h-11`) so it is finger-sized on a phone.

## Parent

[app](../README.md)

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.
