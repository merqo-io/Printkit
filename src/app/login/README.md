# login

## Purpose

The sign-in page (`/login`) â€” email+password and Google
OAuth, plus password reset. There is no sign-up: the tagline says "New to PrintKit? Start in QKit." with QKit linked (`safeQkitUrl`) `/reset-password` completes emailed recovery links.

## Contents

- `layout.tsx` â€” a pass-through server layout that sets the tab title "Sign in"; `page.tsx` is a client component and cannot export `metadata`.
- `page.tsx` â€” `LoginPage()` wraps `LoginScreen` in `<Suspense>` (it reads
  `useSearchParams()` for `?error=oauth` and `?error=link`, shown through
  `initialError`). `LoginScreen` renders the shared `AuthShell` and `LoginForm`
  from `@merqo/ui` and supplies the Supabase calls:
  - Google OAuth via `supabase.auth.signInWithOAuth`, redirecting through
    `/auth/callback`; `queryParams: { hl: "en" }` forces an English consent
    screen regardless of the visitor's browser/account locale.
  - Email+password sign-in via `supabase.auth.signInWithPassword`. Supabase
    errors are returned as `{ error }` and mapped by the shared
    `authErrorMessage(error, context)`, so raw provider text never shows. The
    form owns the email check, the pending state and the 44px touch targets.
  - "Forgot password?" calls `supabase.auth.resetPasswordForEmail` and shows
    the form's inline notice on success or its mapped error. The
    reset link lands on the bare `/auth/callback` URL, which recognises the
    recovery exchange, opens a 15-minute recovery window and forwards to
    `/reset-password`.
  - `Wordmark` (`@/components/wordmark`) is the `AuthShell` wordmark slot; the tagline, subtitle and footer line are `AuthShell` props.
  - During a festival run the shell takes `FestiveLoginDecoration` as `decoration`, a corner `FestiveMotif` as `signature` and a second motif beside the wordmark. None is given `now`, so the server HTML is plain and the browser clock decides after hydration.
  - The line under the card sits on a `bg-background` box the width of its text, so the festive pattern does not run behind it. The box is invisible on an ordinary date and takes no extra height.
  - The return path. `returnPath()` reads `?next=` through
    `safeRedirectPath` (`@merqo/ui`), so an absolute URL, a
    `//host` or a backslash path falls back to `/dashboard`. Password
    sign-in pushes to it. Google sign-in
    sends the bare `/auth/callback` URL as `redirectTo`
    (`authCallbackUrl()`): Supabase honours only an exact allowed Redirect
    URL, and with a query string it fell back to the shared project's Site
    URL (merqo). The return path rides in the `printkit_auth_next` cookie
    instead (`@/lib/auth-return`: `Path=/auth`, ten minutes, `SameSite=Lax`,
    `Secure` on https), which the callback checks again. Without a `next`
    the cookie is cleared. A fragment on the login URL
    (`#booth-<id>`) is put back on a valid `next`: the server never sees a
    fragment, but the browser keeps it across the proxy's redirect here.
- `page.test.tsx` â€” RTL/jsdom tests: the `?error=oauth` banner, the
  QKit pointer replacing sign-up, a rejected password sign-in showing its error, and the Forgot password flow (sends a
  reset email, toasts an error on an empty email or a failed reset call).
  Also the return path: a valid `next` is honoured by password sign-in and
  saved in the cookie for Google sign-in, every flow (reset included) sends
  the bare callback URL, an unsafe `next` falls back to `/dashboard` and
  saves nothing, and a fragment is kept.
- `login-page.dom.test.tsx` â€” RTL/jsdom test asserting the page renders a
  single top-level heading alongside the Google and email/password form.

## Connectivity

Signed-out visitors reach `/login` directly (the landing page,
`src/app/page.tsx`, shows signed-out visitors a Sign in call to `/login` and redirects signed-in vendors to `/dashboard`). A
signed-out request for any other dashboard page arrives as
`/login?next=<path and query>`, set by `updateSession`
(`src/lib/supabase/middleware.ts`). On success the page calls
`router.push(returnPath())` + `router.refresh()`: the page named by `next`,
or `/dashboard` without one. `/dashboard`'s `layout.tsx`
(`getVendorSession()`) is the actual auth gate this page's happy path leads
into.

## Parent

[PrintKit](../../../README.md)

Unexpected OAuth or password request failures restore the controls and retain credentials for retry. Successful navigation retains the pending state while leaving the page.

`layout.tsx` also forces per-request rendering so the nonce CSP from `proxy.ts` reaches this page's scripts.

The login page takes its primitives and `cn` from `@merqo/ui/primitives`.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.
