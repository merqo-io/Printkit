# app

## Purpose

Next.js App Router tree — every page, layout, route handler, and API surface
for this project.

## Contents

- `actions/` — server actions backing Sheet-embedded widgets on the dashboard nav (feedback, "Get help") plus sign-out; see its own README.
- `admin/` — staff-only portal (Overview, Activity), admins at `aal2` only and a 404 for anyone else; see its own README.
- `api/v1/print-jobs/` — inbound `POST` route for calling kits (QKit) to
  queue a print job. Verifies the caller's bearer secret via
  `verifyKitAuth` (`@/lib/kit-auth`), validates the body with a Zod schema
  (`vendor_id` UUID, `payload` object, `source_ref`, optional
  `location_ref`), then delegates to `createPrintJob` (`@/lib/print-jobs`),
  which resolves `location_ref` to a `location_id` (never rejecting the
  job if it doesn't resolve). Returns 401 unauthenticated, 400 invalid
  body, 201 with the new row's `id` on success, or the `createPrintJob`
  error's own status (e.g. 409 on a duplicate `source_kit`+`source_ref`) —
  see its own README.
- `api/v1/print-locations/` — inbound `POST` route calling kits use to
  register/update a print location (e.g. one of QKit's booths) that a
  vendor can pair a bridge device to — see its own README.
- `apple-icon.tsx` — `AppleIcon` route handler; renders `brandIcon(180)` as a 180×180 PNG for iOS home-screen touch icons.
- `about/` — public `/about` page: the shared `AboutMerqo` story for PrintKit, the target of the footer's About link; see its own README.
- `auth/callback/` — Supabase auth callback route (`GET`, OAuth code exchange via `exchangeCodeForSession`); redirects to `next` (same-origin only) or `/dashboard` on success, `/login?error=oauth` on failure or a missing code.
- `auth/confirm/` — `/auth/confirm` page (a Continue button, never consumes the token on GET) and `verify/`, the POST route that verifies an emailed `token_hash`; failures go to `/login?error=link`. See its own README.
- `dev/` — development-only routes that render dashboard states without a session, 404 in production; see its own README.
- `dashboard/` — authenticated vendor area, gated by `layout.tsx`'s `getVendorSession()` and wrapped in `dashboard-nav.tsx`'s composed `@merqo/ui` `DashboardNav`/`AccountMenu` — see its own README.
- `legal/` — public `/legal/terms` + `/legal/privacy` pages (rendered from `@merqo/ui`'s shared content) and the `/legal/accept` interstitial a signed-in vendor is bounced to when their accepted terms/privacy versions fall behind `@merqo/ui`'s `LEGAL_VERSIONS` — see `src/lib/legal-gate.ts` and its hook in `getVendorSession` (`@/lib/vendor-session`).
- `error.tsx` — root-level error boundary (`"use client"`) for every route (landing, login, auth, dashboard — there is no more specific one yet). Renders the shared `ErrorPage` with the `Wordmark` (it also shows a "Reference" line with Next's digest when one is supplied), with a "Try again" (`retry()`, which re-fetches the page from the server like `dashboard/error.tsx`, so a server error does not come straight back) and a "Back to overview" (`next/link`) action. Logs the caught error to the console; the root boundary supplies recovery for all routes.
- `global-error.tsx` — shared `GlobalError` for a failure in the root layout, with inline token copies because the stylesheet has not loaded; the shared heading is "Could not load the app" (0.61.0); "Try again" is `retry()`.
- `mfa/` — the admin second-factor page; see its own README.
- `not-found.tsx` — branded "Page not found" fallback (the shared `NotFound` with the `Wordmark`), linking back to the overview (`/dashboard`). Reached by a stale setup link (`printers/setup/page.tsx` calls `notFound()`) or any unknown route.
- `globals.css` — Tailwind v4 entry point: theme tokens, base layer, and custom utility classes; `@source` includes `node_modules/@merqo/ui/dist` so its components' Tailwind classes get compiled here too. Colour tokens (including `--gold` and `--gold-foreground` for the shared gold `Badge`) are the "Ink and paper" palette: black-ink primary on receipt-paper background (inverted in `.dark`), the warm-grey secondary, and process magenta as the one accent (`magenta` for dots and marks, `magenta-text` for words, `magenta-foreground` for text on a magenta fill). The shadcn `accent` stays a neutral hover surface. `chart-1..5` and `sidebar-*` complete the shadcn set. Neutrals take the paper's warm hue; `muted-foreground` and every `*-text` token clear 4.5:1 on the page. `success`, `warning` and `info` each have a base (dots, fills, tints) and a `-text` variant (words).
- `globals.contrast.test.ts` — parses the `:root` and `.dark` tokens from `globals.css` and asserts WCAG AA for the key pairs (4.5:1 text, 3:1 for input, ring, magenta and chart colours), using `test/color.ts`.
- `icon.tsx` — `Icon` route handler; renders `brandIcon(32)` as a 32×32 PNG favicon (paper "P" on ink with a magenta dot).
- `layout.tsx` — `RootLayout`. Loads `Fraunces`/`Inter`/`JetBrains_Mono` via `next/font/google`, sets `metadata` (title template `PrintKit | %s`, default `PrintKit`, noindex/nofollow robots), wraps children in `next-themes`' `ThemeProvider` (`attribute="class"`, system default), then `TooltipProvider` and `AppLinks` (`@/components/app-link-provider`, so shared client components get `next/link`) around the children and `Toaster`.
- `login/` — sign-in page (no sign-up; new vendors start with QKit), including the "Forgot password?" flow — see its own README.
- `page-titles.test.ts` — checks every page exports its own `metadata.title`, matching its heading, including the two `dev/ui-states/` previews. The label design page ("Label design") and the Bluetooth printer page ("Connect a Bluetooth printer") are covered there too.
- `page.tsx` — `Home`. The public landing at `/` for signed-out visitors (`@/components/landing/*` inside `SiteNav`/`SiteFooter`, plus the shared `BackToTop`, with the footer passing `reserveBackToTop`); a signed-in vendor (`supabase.auth.getUser()`) is redirected to `/dashboard`. Its `metadata.robots` is index/follow, the only page that lifts the layout's noindex.

## Connectivity

`login/` is the vendor auth entry point; `dashboard/` is the authenticated
vendor area, gated by `getVendorSession()` (`@/lib/vendor-session`) inside
`dashboard/layout.tsx` (every `dashboard/*` page inherits the guard from
the layout now, not its own `page.tsx`). `src/proxy.ts` also runs
`updateSession` (session refresh + `/dashboard/*` → `/login` redirect) on
every request via `src/lib/supabase/middleware.ts`. `layout.tsx` (root)
is the ancestor of every route below; `page.tsx` (the public landing, which redirects a signed-in vendor to
`/dashboard`) is the only route directly under `app/` besides the special
Next.js files.
`api/v1/print-jobs/` is the inbound route QKit calls on order-placed;
PrintKit's own outbound callback on job status change is kit-agnostic —
`src/lib/kit-callback.ts`'s `notifyKitPrintStatus`, invoked from
`updatePrintJobStatus` (`@/lib/print-jobs`), looks the calling kit's own
callback config up from `kit_api_keys` rather than assuming QKit.
`dashboard/dashboard-nav.tsx`
calls `actions/feedback.ts` and `actions/support.ts` directly (their
Sheet UI lives inside `@merqo/ui`'s `DashboardNav`, not a page route);
`dashboard/layout.tsx` calls `actions/auth.ts`'s `signOutAction` and renders
`@merqo/ui`'s `LegalFooterLinks` (linking to `legal/terms`/`legal/privacy`)
below `<main>`. The footer link lives in the dashboard shell; the public landing
at `/` carries the shared `SiteFooter`. No `admin/` directory exists yet.

## Parent

[src](../README.md)

Request boundaries use bounded body parsing before privileged work. Pending form states and bridge wake-lock cleanup are covered by component regressions.

`robots.ts` disallows crawling everywhere except the landing at `/` in production (`allow: "/$"`), and the root `metadata.robots` is noindex/nofollow except for `app/page.tsx`, so only the landing can be indexed. The login layout forces per-request rendering so the nonce CSP reaches its scripts.

`page-titles.test.ts` lists the virtual printer page at `/dashboard/printers/virtual`.

Pages here import the shadcn primitives (`Button`, `Input`, `Label`, `Select`, `Badge`, `Switch`, `Tooltip`) and `cn` from `@merqo/ui/primitives`, not from local copies.

Shared pieces (`useAsyncAction`, `ElevatedCard`, `safeRedirectPath`, `themeProps`) are imported from `@merqo/ui` rather than kept as local copies.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

The landing page title reads "Print QKit orders on a label printer" and its description no longer carries a build-status sentence. The login tagline and the printer picker's no-booth message link QKit through safeQkitUrl, and About links both the guides index and the Bluetooth guide.
