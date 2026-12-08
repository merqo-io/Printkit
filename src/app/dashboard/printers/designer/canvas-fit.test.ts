import { describe, expect, it } from "vitest";
import { fitWidthPx, PHONE_GUTTER_PX } from "./canvas-zoom";

describe("fitWidthPx on phones", () => {
  it("uses the container width minus the gutter on both sides, ignoring height", () => {
    const area = { width: 390, height: 200 };
    expect(
      fitWidthPx(area, 40, 60, {
        padding: PHONE_GUTTER_PX,
        widthOnly: true,
      }),
    ).toBe(390 - PHONE_GUTTER_PX * 2);
  });

  it("still limits by height on larger screens", () => {
    expect(fitWidthPx({ width: 1000, height: 700 }, 40, 60)).toBe(424);
  });
});
