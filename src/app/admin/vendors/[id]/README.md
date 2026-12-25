# [id]

## Purpose

`/admin/vendors/[id]`: one vendor. The id is the account's UUID; an id that is
not a vendor's is a 404 (answered with status 200, as `loading.tsx` starts the
response first).

## Contents

- `page.tsx` — calls `requireAdmin()`, then renders the shared
  `AdminVendorPage`: six facts (the plan links to the hub), what needs
  attention, the panels below and recent activity.
- `vendor-panels.tsx` — booths with their printers, and the latest jobs. Feie
  printers never report in, so they are not called offline.
- `loading.tsx` — the shared vendor page skeleton.
- `page.dom.test.tsx` — facts, attention, panels, not found and failed load.

## Parent

[vendors](../README.md)
