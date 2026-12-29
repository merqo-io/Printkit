# components

## Purpose

Shared React components — not scoped to one dashboard sub-route. One
subfolder groups a larger cluster; everything
else sits flat here.

## Contents

- `setup-steps-empty.tsx` — `SetupStepsEmpty({ heading, steps })`: the dashed-border numbered-steps empty state used by the Printers page, bridge page and first-run panel (heading is the `text-base font-semibold` section title), plus `boothPrintingSteps(qkitUrl, email?)` (shared copy; a known `email` adds "Signed in as <email>. Use the same account in QKit." under step 1, because booth lists are per account; the printer step reads "Add your printer here.", matching the first-run copy) and `safeQkitUrl` (falls back to `DEFAULT_QKIT_URL`, `https://qkit.merqo.io/`, when the address is unset or not http(s)). Local so it can be swapped for merqo-ui later.
- `printer-status-row.tsx` — `PrinterStatusRow({ label, printerName, state,
lastSeenAt })`: one booth's printer and whether it is reachable. On a phone the status sits under the booth name instead of beside it, so a long "Offline since" time wraps inside the card. A booth with no printer shows no name line, only the "No printer yet" status. It renders
  what the server already read from `printers.last_seen_at`, the health
  signal every connector shares, so no page needs a live subscription and a
  cloud printer, a 4G printer and a Bluetooth bridge all report the same
  way. It replaced a presence-channel component that only a Bluetooth
  bridge could ever feed.
- `info-button.tsx` — `InfoButton({ topic, ariaLabel? })`: the small "i" next to a badge
  or filter, opening that topic's plain-language explanation from
  `@/lib/printer-info-copy`. It composes shared InfoTooltip with a 24px trigger (44px on coarse pointers) and opens on tap rather than hover, because
  vendors read these on an iPad where a hover tooltip never appears, and the
  trigger is a real button so it is reachable by keyboard. `ariaLabel` overrides the default "What does ... mean?" label when that reads badly.
- `site-nav.tsx` — `SiteNav()`: `@merqo/ui`'s `LandingNav` with the PrintKit wordmark (to `/dashboard`), Guides and About (passed as `links`, so it folds into a burger below `sm`) and a "Sign in" button (to `/login`), the top bar of the public pages (`/about`, `/guides`, the Bluetooth guide). Given a `user` (the signed-in visitor as a `NavUser`, from `getNavUser()`), it shows `@merqo/ui`'s `LandingAccountNav` (Dashboard link, account menu) instead of Sign in; it stays a Server Component, so it passes no function props (such as `LinkComponent`) to the client account nav.
- `app-link-provider.tsx` — `AppLinks({ children })`: `@merqo/ui`'s `AppLinkProvider` fed `next/link`, mounted once in the root layout so every shared client component (account menu, dashboard nav, login forms) navigates client-side. A function prop cannot cross from a Server Component into those client exports, so none passes `LinkComponent`.
- `printers-back-link.tsx` — `PrintersBackLink()`: the `back` slot content for
  the shared `@merqo/ui` `PageHeader` on every child page of Printers, a
  `BackButton` to `/dashboard/printers`.
- `panel.tsx` — `Panel({ as, className, children })`: the bordered container
  dashboard content sits in. Panels are never nested.
- `steps.tsx` — `Steps` and `Step({ number, title })`: the numbered sequence
  used by every printer setup flow.
- `text-link.tsx` — `TextLink`: the one inline link style (accent colour, offset
  underline, visible focus ring).
- `site-footer.tsx` — `SiteFooter({ showSignIn, reserveBackToTop })`: `@merqo/ui`'s shared
  family `Footer` in its compact single-row layout (`layout="compact"`, as in
  QKit; no FAQ link since PrintKit has no `/faq`) with the PrintKit wordmark,
  "a merqo kit" tagline and copyright. The
  dashboard hides the sign-in link (everyone there is signed in); the public
  `/about` page and Bluetooth guide show it. Pages that render `BackToTop` (landing, Bluetooth guide) pass `reserveBackToTop`. Same adapter shape as
  StockKit's `SiteFooter`.
- `wordmark.tsx` — `Wordmark({ className })`: the "PrintKit" brand mark
  (magenta "Print" + plain "Kit") as a thin wrapper over `@merqo/ui`'s
  `Wordmark`. The shared shell always sets a size (default `text-xl`), so
  callers inside a sized parent pass a `text-*` class. Used by the dashboard navigation, reset-password page, Bluetooth guide, `src/app/error.tsx` and
  `src/app/login/page.tsx`.

## Connectivity

`wordmark.tsx` is used by `src/app/error.tsx` and
`src/app/login/page.tsx` . `printer-status-row.tsx` announces its status text through a polite live region and is used by overview and printers pages; offline timestamps use the shared `formatDateTime` from `@merqo/ui` (Singapore timezone).
`ui/` is used throughout `src/app/` and `src/components/`.

## Parent

[PrintKit](../../README.md)

- `labels-plan-notice.tsx` - `LabelsPlanNotice({ vendorId })`: async server component that warns (`WarningNotice`) when `vendorHasLabelAccess` is `false`, and renders nothing when it is `true` or the lookup failed. Overview, Printers, Choose a printer and Set up a printer call it inside their `Promise.all`, directly under `PageHeader`; it never blocks setup.
- `labels-upgrade-message.tsx` - `LabelsUpgradeMessage`: the labels-blocked message with "Upgrade in your merqo account" rendered as a `TextLink` to the merqo dashboard (same tab).

Shared components import shadcn primitives and `cn` from `@merqo/ui/primitives`; `Alert` too. `button-touch.dom.test.tsx` guards the 44px touch sizes of the shared `Button`. `warning-notice.tsx` is `Alert` in the warning colours (`@merqo/ui` has no warning variant) with `role="note"`, for notices that are on the page at load. `warning-notice.dom.test.tsx` covers it.

`site-nav.tsx`'s header Sign in button is `h-11` (44px) to match the shared `LandingNav` tap targets.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

`printer-offline-hint.tsx` — `PrinterOfflineHint({ printer, href, linkLabel })`, the one-line offline advice per connector, shared by Overview and Printers, so it names no control that only one of them has (the Bluetooth line covers both a Chrome device and a Raspberry Pi, and says the booth may be paused, since a paused bridge reads as offline). A dev-only model gets the generic line; `href` and `linkLabel` are optional, and Printers leaves them out for it while Overview keeps its link to Printers. Its link is padded to a phone-sized tap area with an equal negative margin, so line spacing is unchanged; below `md` it never breaks mid-phrase.

oothPrintingSteps links its printer step to the printer picker and tells the vendor to use the "Print test label" button on the Printers page.
