# src

## Purpose

The Raspberry Pi agent's source, built to `../dist/` by `npm run build`.

## Contents

- `cli.ts` — `pair`, `use`, `run`.
- `client.ts` — PrintKit's agent endpoints, including the strict check of the print-attempt timestamp (`checkedSentAt`, `isRealCalendarTime`).
- `loop.ts` — poll, print, report, with backoff, and a growing pause in claiming after a failed print.
- `config.ts` — the token and chosen printer, stored with mode 600.
- `printer.ts` — the NIIMBOT adapter over `@mmote/niimblue-node`.
- `*.test.ts` — run by PrintKit's own Vitest config; excluded from the
  build.

## Parent

[bridge-agent](../README.md)

The polling client binds result reports to the claimed job attempt. Configuration tests cover private credential storage; mocked transport tests do not establish physical printer behavior.

Batch jobs are delivered as separate label jobs. The loop regression suite covers independent success and failure for a three-label order.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.

`loop.ts` claims a job only after `printer.connect()` succeeds, retries the label download and the result report within bounds, and `cli.ts` exits 78 when unpaired or not set up, which the systemd unit does not restart.
