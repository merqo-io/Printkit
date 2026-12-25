# Test fixtures

## Purpose

Shared fixtures for integration and editor tests.

## Contents

- `qkit-print-job.json` - the exact request qkit sends to `POST /api/v1/print-jobs` (`headers` and `body`) for a label order with `payload.queue_position`. `src/app/api/v1/print-jobs/print-chain.integration.test.ts` consumes it; copy it byte-for-byte into qkit tests.
- `portrait-sticker-template.ts` - a fixed 40x60 mm design for the label designer tests, so their millimetre expectations do not move with the default design.

## Parent

See the repo root [README.md](../../../README.md).
