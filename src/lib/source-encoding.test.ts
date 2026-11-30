import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Built from the code point so this file does not contain the character it scans for.
const REPLACEMENT = String.fromCharCode(0xfffd);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("source encoding", () => {
  // A mis-saved file turns characters like "×" or "…" into U+FFFD, which then
  // shows up as a question-mark box in the UI.
  it("has no U+FFFD replacement characters in src ts/tsx files", () => {
    const offenders = sourceFiles(join(process.cwd(), "src")).filter((file) =>
      readFileSync(file, "utf8").includes(REPLACEMENT),
    );
    expect(offenders).toEqual([]);
  });
});
