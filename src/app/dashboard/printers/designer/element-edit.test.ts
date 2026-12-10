import { describe, expect, it } from "vitest";
import { defaultStickerTemplate } from "@/lib/sticker-template";
import { alignOnSticker, stepFontSize } from "./element-edit";

const template = defaultStickerTemplate;
const element = { ...template.elements[0], widthMm: 10, heightMm: 6 };

describe("alignOnSticker", () => {
  it("places against the margins on each edge", () => {
    expect(template.widthMm).toBe(40);
    expect(template.heightMm).toBe(60);
    expect(template.marginMm).toBe(2);
    expect(alignOnSticker(template, element, "left")).toEqual({ xMm: 2 });
    expect(alignOnSticker(template, element, "right")).toEqual({ xMm: 28 });
    expect(alignOnSticker(template, element, "top")).toEqual({ yMm: 2 });
    expect(alignOnSticker(template, element, "bottom")).toEqual({ yMm: 52 });
  });

  it("centres on the sticker", () => {
    expect(alignOnSticker(template, element, "center")).toEqual({ xMm: 15 });
    expect(alignOnSticker(template, element, "middle")).toEqual({ yMm: 27 });
  });

  it("rounds to one decimal", () => {
    const odd = { ...element, widthMm: 10.3, heightMm: 5.7 };
    expect(alignOnSticker(template, odd, "center")).toEqual({ xMm: 14.9 });
    expect(alignOnSticker(template, odd, "middle")).toEqual({ yMm: 27.2 });
  });
});

describe("stepFontSize", () => {
  it("steps by a tenth of a millimetre without float drift", () => {
    expect(stepFontSize(6, 1)).toBeCloseTo(6.1, 10);
    expect(stepFontSize(6, -1)).toBeCloseTo(5.9, 10);
  });

  it("stops at the schema limits", () => {
    expect(stepFontSize(30, 1)).toBeCloseTo(30, 5);
    expect(stepFontSize(1, -1)).toBeCloseTo(1, 5);
  });
});

describe("stepFontSize rounding", () => {
  it("never accumulates float drift over repeated steps", () => {
    let size = 3;
    for (let i = 0; i < 5; i += 1) size = stepFontSize(size, 1);
    expect(size).toBe(3.5);
  });
});
