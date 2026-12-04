# e2e

## Purpose

Playwright end-to-end smoke tests. They need only `pnpm dev` and
`playwright install`, with dummy Supabase values and no live database.

## Contents

- `smoke.spec.ts` — public smoke: `/login` renders its "Continue with Google"
  button, and the public `/guides/bluetooth-printers` guide renders its
  heading.
- `auth-guard.spec.ts` — signed-out route protection: `/` stays on the public
  landing (its "Every order, printed for you." h1 renders) and `/dashboard` ends at `/login`; a deeper dashboard link ends at `/login` with its path
  and query as `next`, and a fragment on it is still on the login URL.
  `src/proxy.ts`
  resolves `user: null` locally when there is no session cookie, so the
  redirect fires without a database.

- `dashboard-states.spec.ts` — dashboard UI that needs a session, checked
  through the development-only `/dev/ui-states/` routes
  (`src/app/dev/ui-states/`), which render the real components without one.
  The "Needs a booth" note reads as one sentence for one and for three
  orders, with only the "Needs a booth (N)" phrase linked, and ends by saying printkit remembers the booth choice. The dashboard error page renders inside
  its layout, and "Try again" re-fetches the Server Component that threw: a
  cookie makes the page throw, the test clears it and clicks "Try again".
  Each test saves a screenshot (`unrouted-notice.png`,
  `dashboard-error.png`) to its `test-results/` folder.

## Connectivity

Run by `pnpm test:e2e` (`playwright.config.ts`, which starts `pnpm dev`) and
by the `e2e (public smoke)` job in `.github/workflows/ci.yml`. Vitest does
not pick these files up: its `include` covers `test/`, `src/` and
`bridge-agent/src/` only.

## Parent

[PrintKit](../README.md)

- `csp.spec.ts`: in CI (production build) `/login` serves a nonce CSP with nonced scripts and no violations, and a static guide page keeps the static policy.
- `signed-in-smoke.spec.ts`: signed in as a vendor, `renderSmoke` over every dashboard page, failing on a 5xx, error boundary, page error, CSP violation or 404. It starts the stand-in below itself and runs in its own Playwright project after the others. It sees empty data, not seeded rows.
- `mock-supabase.ts`: not a spec; a small `http` server standing in for GoTrue and PostgREST, plus `signedInCookie()`, which builds the Supabase auth cookie for a signed-in session.
