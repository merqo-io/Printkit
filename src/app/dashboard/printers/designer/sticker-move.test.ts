import { describe, expect, it } from "vitest";
import { defaultStickerTemplate } from "@/lib/sticker-template";
import { findFreeSpot, findOpenSpot } from "./sticker-move";

describe("findFreeSpot", () => {
  it("uses the top-left margin corner on an empty area", () => {
    const [first] = defaultStickerTemplate.elements;
    const template = {
      ...defaultStickerTemplate,
      elements: [{ ...first, xMm: 20, yMm: 40, widthMm: 5, heightMm: 5 }],
    };
    expect(findFreeSpot(template, 10, 6)).toEqual({ xMm: 2, yMm: 2 });
  });

  it("skips past occupied elements", () => {
    const spot = findFreeSpot(defaultStickerTemplate, 30, 2);
    expect(spot).toEqual({ xMm: 2, yMm: 11 });
  });

  it("falls back to the margin corner when nothing is free", () => {
    expect(findFreeSpot(defaultStickerTemplate, 36, 56)).toEqual({
      xMm: 2,
      yMm: 2,
    });
  });
});

describe("findOpenSpot", () => {
  it("is null when nothing is free", () => {
    expect(findOpenSpot(defaultStickerTemplate, 36, 56)).toBeNull();
  });
});
