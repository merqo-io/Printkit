# supabase

## Purpose

The three Supabase client constructors, each scoped to the `printkit` schema
and to one specific execution context — client component, server
(session-scoped), and middleware. Getting the wrong one in the wrong
context is either a build error (browser APIs on the server) or an RLS
bypass (service client where a session client belongs), so the split is
deliberate.

## Contents

- `client.ts` — `createClient()`: browser client for Client Components,
  built with `NEXT_PUBLIC_SUPABASE_*` (publishable key, RLS-enforced).
  Passes `cookieOptions: { domain: process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN }`
  when that env var is set (Vercel Production only), scoping the auth
  cookie to `.merqo.io` so a session carries across every merqo kit.
- `server.ts` — `createServerClient()`: session-scoped server client
  (cookie-backed via `next/headers`, RLS-enforced) for Server Components/
  Actions/Route Handlers acting as the signed-in vendor, same conditional
  `cookieOptions.domain` as `client.ts`.
  `createServiceClient()`: service-role client that **bypasses RLS** —
  only for Server Actions/Route Handlers that must act across vendors
  (the `/api/v1/*` cross-kit API, admin-style reads). Never import this
  into a client component. `cookieOptions` intentionally omitted here —
  it never writes session cookies.
  Both are generic over `Database`/`"printkit"` (see `@/lib/types`).
- `middleware.ts` — `updateSession(request)`: refreshes the Supabase
  session cookie and redirects unauthenticated requests to `/dashboard/*`
  (`isProtectedPath`) to `/login`. The path and query the visitor asked
  for go along as `next`, so the login page can return there after
  sign-in; a bare `/dashboard` is where sign-in lands anyway and adds no
  `next`. Any other query parameter is dropped from the `/login` URL. A URL
  fragment never reaches the server, so it is not in `next`. A signed-in
  visitor on `/login` is redirected to the safe `next` (its own query kept)
  or `/dashboard`, carrying refreshed auth cookies on the redirect. That
  bounce is skipped when `?error=` is set (`oauth` or `link`) or the recovery-window cookie
  exists, since those pages must still show. `/admin` and `/mfa` only get the
  session refreshed, never a `/login` redirect, so their own gate can answer
  with a 404. Called from `src/proxy.ts`.

## Connectivity

`proxy.ts` calls `updateSession` on every request. Server Components/
Actions call `createServerClient`/`createServiceClient`; Client Components
call `createClient`.

## Parent

[lib](../README.md)

`middleware.ts` clears the host-only copy of any auth cookie the browser sends twice (host-only plus `.merqo.io`) on every request, with no one-time marker, so a re-created duplicate cannot send the vendor back to /login.

`client.ts` and `server.ts` are thin adapters over `@merqo/ui/supabase` and `@merqo/ui/supabase/server`, supplying the `printkit` schema, the cookie domain and the env; `middleware.ts` stays local and uses the shared `safeRedirectPath`.
