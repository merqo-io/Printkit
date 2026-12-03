import { describe, expect, it } from "vitest";
import { MIN_REGULAR_PRINT_PX, needsBoldFace } from "./print-legibility";

const regular = (designPx: number, scale = 1) =>
  needsBoldFace({ bold: false, designPx, scale });

describe("needsBoldFace", () => {
  it("switches exactly at the threshold", () => {
    expect(regular(MIN_REGULAR_PRINT_PX - 0.1)).toBe(true);
    expect(regular(MIN_REGULAR_PRINT_PX)).toBe(false);
    expect(regular(MIN_REGULAR_PRINT_PX + 0.1)).toBe(false);
  });
  it("keeps an already bold field bold at any size", () => {
    expect(needsBoldFace({ bold: true, designPx: 100, scale: 1 })).toBe(true);
  });
  it("judges the printed size, so a shrinking scale bolds larger text", () => {
    expect(regular(MIN_REGULAR_PRINT_PX + 4, 1)).toBe(false);
    expect(regular(MIN_REGULAR_PRINT_PX + 4, 0.5)).toBe(true);
  });
  it("judges pixels, so the same millimetres differ between 203 and 300 dpi", () => {
    expect(regular(18)).toBe(true);
    expect(regular(26)).toBe(false);
  });
});
