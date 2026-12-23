import { describe, expect, it } from "vitest";
import { parseKeyOptions } from "../../scripts/create-kit-key-input.mjs";
import { BENCH_SOURCE_KIT, TEST_PRINT_SOURCE_KIT } from "./test-print";

// scripts/create-kit-key-input.mjs hardcodes these slugs as reserved.
describe.each([
  [TEST_PRINT_SOURCE_KIT, "printkit-test"],
  [BENCH_SOURCE_KIT, "printkit-bench"],
])("source kit %s", (kit, slug) => {
  it("keeps its value and cannot be a kit's slug", () => {
    expect(kit).toBe(slug);
    expect(() => parseKeyOptions([kit])).toThrow("is reserved");
  });
});
