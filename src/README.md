# src

## Purpose

The PrintKit application source.

## Contents

- `app/`: the App Router tree (landing, vendor dashboard, device and kit API routes, auth).
- `components/`, `lib/`: UI and domain logic (connectors, job dispatch, printers).
- `assets/`: static assets bundled with the app.
- `proxy.ts`: Next 16 proxy. Refreshes the Supabase session, then sets the CSP (a per-request nonce on dynamic routes, the static policy elsewhere) and `X-Robots-Tag` off production. `createProxy` comes from `@merqo/ui/next`; the nonce route list lives in `lib/nonce-routes.ts`.

## Parent

[PrintKit](../README.md)
