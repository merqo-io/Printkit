# bridge-agent

## Purpose

A small Node program that turns a Raspberry Pi into a print bridge: it asks
PrintKit for jobs and prints them on a Bluetooth label printer sitting next
to it. It exists for vendors who already own a Bluetooth printer but cannot
leave an Android phone beside it all day.

This is the least recommended way to print with PrintKit, and the vendor
guide says so. A printer that reaches PrintKit by itself needs none of this.

It is a PrintKit client, not a CloudPRNT client: the Pi cannot hold a vendor
session, so it authenticates with its own device token and polls PrintKit's
own agent endpoints.

## Contents

- `src/client.ts` — `PrintkitClient`: pair, poll, download a label, report
  the outcome. It refuses a non-HTTPS PrintKit address (plain HTTP only to
  this machine), a token not in PrintKit's format and a job id that is not
  a UUID, since all three come from a file or the network. `UnauthorizedError`
  and `HttpError` let the loop tell a passing fault (retry) from a final
  answer or a revoked token.
- `src/loop.ts` — `runOnce`/`runLoop`. One job at a time, claimed only once
  the printer is connected. A print failure is reported rather than retried,
  because PrintKit owns the retry decision and a silent retry would burn
  labels; downloads and reports are retried. An unreachable printer or
  PrintKit backs off exponentially to a minute. A failed print pauses
  claiming (30 seconds, doubling to 5 minutes).
- `src/config.ts` — the agent token and chosen printer, stored in
  `~/.printkit-bridge/config.json` with mode `600`: whoever can read that
  file can print to that one printer.
- `src/printer.ts` — the Bluetooth adapter over `@mmote/niimblue-node`
  1.3.0 (MIT, pinned exactly): `initClient("ble", address)`, then
  `ImageEncoder.encodeImage` and `printImages`, the same calls its own CLI
  makes. The module is loaded at call time so `pair` and `use` still work
  on a machine without it. The print task (`B1`, `D110`, ...) is the one
  chosen with `use`, or whatever the printer reports when none was chosen.
- `src/cli.ts` — `printkit-bridge pair <code> | use <name> [model] | run`.
- `install.sh` and `printkit-bridge.service` — install BlueZ and the build
  tools, build the agent, install it under `/opt/printkit-bridge`, link
  `printkit-bridge` into `/usr/local/bin`, and run it at boot under the
  vendor's own user. The unit grants only `CAP_NET_RAW`/`CAP_NET_ADMIN`
  (what a raw HCI socket needs) and limits writes to the agent's own
  config directory.
- `tsconfig.json` — builds `src/` to `dist/` (tests excluded).

## Setup

1. In PrintKit, add a Bluetooth printer to a booth and choose Raspberry Pi.
   PrintKit shows an 8-character pairing code, good for 10 minutes and
   usable once.
2. On the Pi (Raspberry Pi OS, Node 24+):
   `git clone --depth 1 https://github.com/merqo-io/Printkit.git`, then
   `cd Printkit/bridge-agent`. The repo is public, so no release is needed.
3. On the Pi, inside the folder: `sudo ./install.sh`
4. `printkit-bridge pair <code>`
5. `printkit-bridge use "<printer Bluetooth name or address>" B1`
6. `sudo systemctl start printkit-bridge@<user>.service`

`PRINTKIT_URL` overrides the PrintKit host (for a preview deployment);
`PRINTKIT_BRIDGE_HOME` overrides the config directory.

## Updating

In the cloned folder, `git pull`, then `cd bridge-agent` and
`sudo ./install.sh`. It rebuilds, installs and restarts the service if it was
running; pairing and the chosen printer are kept. A stopped service stays
stopped, so start it yourself.

A stop or restart (including the one `install.sh` does) lets the job in hand
print and report first and claims nothing new. That is usually immediate; with
PrintKit unreachable it can take a few minutes, and is cut off at 210 seconds.

The agent reads its settings only when it starts. After `pair` or `use` on a
running service, run `sudo systemctl restart printkit-bridge@<user>.service`.

## When things go wrong

- **Printer off or out of range.** The agent asks for no job until the
  printer answers, so jobs stay queued and the printer is not shown online.
  It retries, backing off to once a minute.
- **Out of labels or lid open.** The printer connects but the print fails.
  That job is reported failed, and the agent claims nothing for 30 seconds,
  doubling after each further failed print up to 5 minutes, then tries one
  job. It recovers by itself once the printer is fixed, and the wait starts
  over after a label prints. Failed jobs can be reprinted from the dashboard.
  During a pause longer than 150 seconds the booth shows as offline, and
  labels still queued after 30 minutes expire.
- **Network or PrintKit fault.** Polling backs off; the label download and
  the result report are retried, the report until about two minutes after the
  job was claimed. If the report of a printed label never gets through, `journalctl` says so: check for the label before reprinting.
- **Unpaired.** After at least five refusals in a row over two minutes the
  agent exits with code 78. The unit shows as failed and is not restarted.
  Run `pair` again, then restart the service. A missing pairing or printer at
  start exits the same way. Other failures are restarted.

## Troubleshooting

These come from the Bluetooth library's own Linux notes (`@stoprocent/noble`).

- **Nothing connects, no error.** The service lacks Bluetooth permission.
  Run the agent through systemd, not by hand, or run it by hand with
  `sudo`.
- **Connects on a laptop, not on the Pi.** Add `DisablePlugins=pnat` to the
  bottom of `/etc/bluetooth/main.conf` and reboot.
- **A USB Bluetooth dongle is plugged in.** Pick the adapter with
  `Environment=NOBLE_HCI_DEVICE_ID=1` in the unit.
- **The printer is never found by name.** Use its address instead:
  `bluetoothctl scan on` lists it.

## Not verified yet

The upstream library is tested on Windows and macOS. Linux goes through
noble's HCI binding, which is widely used on a Pi, but no label has been
printed from one here. Everything is covered by tests against a fake
printer library and a fake PrintKit, and the agent builds and runs its CLI.
That is the hardware gate the printer catalog's `hardwareVerified` flag
waits on.

## Parent

See the repo root [README.md](../README.md).

Agent HTTP requests have a ten-second deadline, including response downloads,
and reject redirects. A stalled service returns control to the polling loop's
backoff; pairing codes and request bodies are never forwarded through redirects.
Printer hardware operations remain separate from the HTTP deadline.

## Attempt protocol deployment

The bundled client and browser bridge carry the claimed `sent_at` timestamp
through printing to result settlement without converting it through Date.
External agents must send `{result, sent_at}`; a result without its claim
timestamp cannot safely settle a job and is rejected. There is no legacy fallback.

For a phased rollout, first add `sent_at` to next-job responses, then update
all agents, then enforce it on result requests. Alternatively pause and restart
agents during a coordinated server/client deployment. Refresh already-open
browser bridges after deployment. Old clients fail closed rather than overwrite
a newer attempt; restart or update them before resuming the queue.

## Reproducible installation

The installer requires the committed package-lock.json and runs npm ci with lifecycle scripts disabled. It explicitly rebuilds only the locked native Bluetooth/USB packages as the ordinary service user, then builds the agent and removes development dependencies. Root copies the completed files; dependency scripts never run as root. Shell source paths are passed as positional arguments, so spaces and apostrophes remain literal. The installer aborts on a failed locked install. The locked transitive dependency `cross-spawn` is 7.1.2, and `zod` is pinned to 4.6.6 through an `overrides` entry in package.json (the niimblue-node parent asks for ^3.25.76).

Operator regression tests use a fake npm executable and temporary directories: node --test test/operators/*.test.mjs. Bluetooth installation and physical printing still require Raspberry Pi hardware validation.

Visible copy writes kit names in PascalCase (QKit, PrintKit) and merqo in lowercase; identifiers, slugs and URLs keep their lowercase form.
