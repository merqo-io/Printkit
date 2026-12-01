import { readStored, writeStored } from "@merqo/ui";

const KEY = "printkit:bridge-mode";

export function isBridgeModeEnabled(): boolean {
  return readStored(KEY) === true;
}

export function setBridgeModeEnabled(enabled: boolean): void {
  writeStored(KEY, enabled);
}
