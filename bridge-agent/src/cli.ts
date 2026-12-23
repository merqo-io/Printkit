#!/usr/bin/env node
import { userInfo } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { PrintkitClient } from "./client.js";
import { readConfig, writeConfig, configPath } from "./config.js";
import { runLoop } from "./loop.js";
import { createBluetoothPrinter } from "./printer.js";

const DEFAULT_BASE_URL = "https://printkit.merqo.io";
/**
 * For states only a person can fix (not paired, no printer). It matches
 * RestartPreventExitStatus in the systemd unit, so those stay stopped while
 * every other failure is restarted.
 */
const EXIT_NEEDS_SETUP = 78;
/**
 * A step that never returns must not hold up a restart. Longer than the
 * slowest job takes to report, shorter than the unit's TimeoutStopSec.
 */
const SHUTDOWN_DEADLINE_MS = 210_000;

/** Aborts on the first SIGTERM or SIGINT, so the job in hand can finish. */
function stopOnSignal(): AbortSignal {
  const stop = new AbortController();
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      log(`${signal}: stopping after any job in progress.`);
      stop.abort();
      setTimeout(() => process.exit(1), SHUTDOWN_DEADLINE_MS).unref();
    });
  }
  return stop.signal;
}

function log(message: string): void {
  process.stdout.write(`${message}\n`);
}

function fail(message: string, code = 1): never {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

/** A running service read its settings at start, so it has to be restarted. */
function restartHint(): void {
  log(
    `If the service is already running, restart it: sudo systemctl restart printkit-bridge@${userInfo().username}.service`,
  );
}

async function pair(code: string): Promise<void> {
  if (!code) fail("Usage: printkit-bridge pair <code>");
  const baseUrl = process.env.PRINTKIT_URL ?? DEFAULT_BASE_URL;

  const token = await PrintkitClient.pair(baseUrl, code);
  const existing = await readConfig();
  await writeConfig({ baseUrl, token, printer: existing?.printer });

  log(`Paired. Settings saved to ${configPath()}`);
  log("Next: printkit-bridge use <printer name>");
  restartHint();
}

async function choosePrinter(name: string, model: string): Promise<void> {
  if (!name) fail("Usage: printkit-bridge use <printer name> [model]");
  const config = await readConfig();
  if (!config) fail("Not paired yet. Run: printkit-bridge pair <code>");

  await writeConfig({ ...config, printer: { name, model: model || "B1" } });
  log(`Printer set to ${name} (${model || "B1"})`);
  restartHint();
}

async function run(): Promise<void> {
  const config = await readConfig();
  if (!config) {
    fail("Not paired yet. Run: printkit-bridge pair <code>", EXIT_NEEDS_SETUP);
  }
  if (!config.printer) {
    fail(
      "No printer chosen yet. Run: printkit-bridge use <printer name>",
      EXIT_NEEDS_SETUP,
    );
  }

  const client = new PrintkitClient(config.baseUrl, config.token);
  const printer = createBluetoothPrinter({
    address: config.printer.name,
    model: config.printer.model,
    log,
  });

  log("Waiting for print jobs. Press Ctrl+C to stop.");
  const outcome = await runLoop({
    client,
    printer,
    log,
    sleep: (ms) => delay(ms),
    stop: stopOnSignal(),
  });
  // Explicit, because open Bluetooth handles can keep Node alive for good.
  process.exit(outcome === "unpaired" ? EXIT_NEEDS_SETUP : 0);
}

function usage(): void {
  log("printkit-bridge <command>");
  log("");
  log("  pair <code>            Pair this device with a printer in PrintKit");
  log("  use <name> [model]     Choose which Bluetooth printer to print on");
  log("  run                    Print jobs until stopped");
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case "pair":
      await pair(args[0] ?? "");
      return;
    case "use":
      await choosePrinter(args[0] ?? "", args[1] ?? "");
      return;
    case "run":
      await run();
      return;
    default:
      usage();
  }
}

main().catch((err: unknown) => {
  fail(String(err));
});
