# Test fixtures

## Purpose

Shared request fixtures for integration tests.

## Contents

- `qkit-print-job.json` - the exact request qkit sends to `POST /api/v1/print-jobs` (`headers` and `body`) for a label order with `payload.queue_position`. `src/app/api/v1/print-jobs/print-chain.integration.test.ts` consumes it; copy it byte-for-byte into qkit tests.

## Parent

See the repo root [README.md](../../../README.md).
