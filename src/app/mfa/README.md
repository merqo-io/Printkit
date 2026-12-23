# mfa

## Purpose

`/mfa`, where an admin sets up or enters a TOTP code to reach `aal2`. It lives
outside `/admin` so that gate cannot loop back here, and is a 404 for everyone
but admins (`requireAdminMember()`).

## Contents

- `layout.tsx` — member-only gate above the loading state, so a denial keeps its
  404 status.
- `page.tsx` — reads the factors and renders the form in `AuthShell`; an admin
  already at `aal2` goes to `/admin`.
- `mfa-form.tsx` — wires the shared `MfaForm` to Supabase enrol and verify, with
  sign out as the way out.
- `loading.tsx` — the card skeleton.
- `loading.dom.test.tsx`, `mfa-form.dom.test.tsx` — loading state, enrol and
  verify. The gate is covered by `../admin/gate.test.ts`.
