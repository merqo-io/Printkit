# landing

## Purpose

The public landing at `/` for signed-out visitors, shown in `src/app/page.tsx`
between the shared `SiteNav` and `SiteFooter`. PrintKit is "In build", so the
page never reads as live and carries no price.

## Contents

- `hero.tsx` - `Hero`: the In build badge and explainer, H1, lede, Sign in and See how CTAs, and a demo of a label printing as a QKit order lands on an `ElevatedCard`. Server render, no JavaScript and reduced motion show the finished frame; otherwise it plays once after mount, with Replay.
- `print-story.tsx` - `PrintStory`: the "one story, two devices" section on `@merqo/ui`'s `DeviceStory`. The customer's phone and the vendor's dashboard are two `PhoneFrame`s read from one reducer; tapping a step, a device tab or a button in either screen moves both. The queued job prints itself after `PRINT_DELAY_MS`; reduced motion settles to the final stage.
- `story-state.ts` - the pure state machine (stages, acts, step and screen mapping, cues, announcements). `story-state.test.ts` covers it.
- `story-steps.ts` - the four steps' copy (pair printer, order in, label prints, job in history).
- `story-screens.tsx` - the two framed screens: a QKit-style ordering screen and the PrintKit dashboard with the NIIMBOT B1 label.
- `sections.tsx` - `LandingValue` (three value cards), `LandingFaq` (exactly three rows plus a link to `/guides/bluetooth-printers`) and `LandingClosing` (`ClosingCall`).
- `screens.tsx` - shared pieces: the hero's job screen, the printer slot and the label. Every string is a real one: the Bridge panel's button and status text, `JobStatusBadge`, and the label designer's sample fields.
- `rhythm.ts` - shared container and section padding classes.
- `print-story.dom.test.tsx` - step switching, both devices updating, reduced motion.
- `guardrails.dom.test.tsx` - no em dash, price or live claim; In build badge; four story steps and three FAQ rows; guide link; reduced-motion final state; only the catalog's hardware-verified printers are named or implied.

Buttons, the guide link and the story's in-screen buttons have a minimum height of 44px (`min-h-11`) for touch.

## Parent

[components](../README.md)

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

The mock dashboard screens use the real wording: a "Connect printer" button and a "Connected" / "Not connected" status, with no Printing switch.
