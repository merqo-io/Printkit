# Sticker preview

Authenticated, rate-limited POST rendering of a validated sticker template using sample order data. The request is capped at 32 KiB; invalid geometry and overflow produce errors rather than a cropped preview. Logos are drawn, but only from the signed-in vendor's own storage folder; others are skipped. This endpoint never creates a print job.

The sample values include a "Queue #4" line, so the preview shows the Queue position field when a design has one, and the small line a real order adds to a design without one.

The route renders the posted design, not the default label; `route.test.ts` posts the portrait sticker from `src/test/fixtures/` to check that a design without a queue slot gets the queue line.
