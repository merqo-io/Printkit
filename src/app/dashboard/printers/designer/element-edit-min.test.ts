import { describe, expect, it } from "vitest";
import { LEGIBLE_FONT_MM, MIN_FONT_MM, stepFontSize } from "./element-edit";

describe("font size floor", () => {
  it("allows 1 mm and stops there", () => {
    expect(MIN_FONT_MM).toBe(1);
    expect(LEGIBLE_FONT_MM).toBeCloseTo(1.5, 5);
    expect(stepFontSize(1.2, -1)).toBeCloseTo(1.1, 5);
    expect(stepFontSize(1, -1)).toBeCloseTo(1, 5);
  });
});
