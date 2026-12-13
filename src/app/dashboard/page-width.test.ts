import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findPageWidthViolations } from "@merqo/ui";

const ROOT = __dirname;

function pageFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pageFiles(path);
    return entry.name === "page.tsx" || entry.name === "loading.tsx"
      ? [path]
      : [];
  });
}

describe("dashboard page widths", () => {
  const files = pageFiles(ROOT);

  it("finds the dashboard pages and skeletons", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  // Width comes from PageContainer; a literal max-w-* in a page or skeleton
  // brings back the per-page caps that made routes jump between widths.
  it.each(files.map((file) => [file.slice(ROOT.length + 1), file]))(
    "%s has no max-w-* class",
    (name, file) => {
      expect(
        findPageWidthViolations(readFileSync(file, "utf8")),
        `${name} must use PageContainer width instead of max-w-*`,
      ).toEqual([]);
    },
  );
});
