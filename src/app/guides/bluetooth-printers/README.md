# bluetooth-printers

## Purpose

The public guide for Bluetooth printers. It opens by saying the printer needs
a second device beside it all day, then gives complete steps.

## Contents

- `page.tsx` — why a helper device is needed and which devices can be one
  (Chrome on Android, Windows or macOS, never an iPad), phone and laptop
  steps, Raspberry Pi
  steps (install Node 24 and git, clone the public repo from the `merqo-io` organization, run
  `bridge-agent/install.sh`, pair, choose the printer, start the service),
  and a troubleshooting FAQ (including that a
  failed label pauses printing until Resume is pressed, and a paused booth
  reads as offline).
  Headings use the display face; "Read this first" is a warning `Alert` (`role="note"`, via `WarningNotice`); step numbers match the setup flows' `Step` marker.
  Opens with `SiteNav` (Dashboard and the shared `LandingAccountNav` menu when signed in, from `getNavUser()`) and ends with `SiteFooter` (sign-in shown) and the shared `BackToTop` (the footer passes `reserveBackToTop` so the button never covers its links), like every public page.
  Ends with a "set up a printer" text link beside the help hint. Opens by naming PrintKit the print companion for QKit booths. Its tab title "Bluetooth printers" goes through the root template. The title is the shared `@merqo/ui` `PageHeader` rather than a hand-styled `h1`.

## Parent

[guides](../README.md)

The phone and laptop steps follow the dashboard's order: Printers, Choose a printer, Set up this printer (NIIMBOT B1), Connect a Bluetooth printer, Connect printer, pick it from Chrome's list, Print test. Keep the tab open (a reload or closing it stops printing; press Reconnect printer and pick the printer again). The Raspberry Pi steps sit under an "Advanced" heading with `id="pi"`, which the setup page links to. The `#why` anchor is linked from the add-printer picker.

It links back to the `/guides` index, and its section headings use the shared card-title recipe (`text-2xl font-bold tracking-tight`).

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.
