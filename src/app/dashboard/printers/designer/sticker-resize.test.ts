import { describe, expect, it } from "vitest";
import { defaultStickerTemplate } from "@/lib/sticker-template";
import {
  clampEdit,
  clampSize,
  MIN_ELEMENT_MM,
  resizeBox,
} from "./sticker-move";

const template = defaultStickerTemplate;
const box = { xMm: 10, yMm: 10, widthMm: 10, heightMm: 8 };
const { widthMm: W, heightMm: H, marginMm: m } = template;

describe("resizeBox", () => {
  it("grows from the south-east corner and keeps the origin", () => {
    expect(resizeBox(template, "se", box, { dx: 5, dy: 3 })).toEqual({
      xMm: 10,
      yMm: 10,
      widthMm: 15,
      heightMm: 11,
    });
  });

  it("moves the origin when dragging the north-west corner", () => {
    expect(resizeBox(template, "nw", box, { dx: -4, dy: -2 })).toEqual({
      xMm: 6,
      yMm: 8,
      widthMm: 14,
      heightMm: 10,
    });
  });

  it("stops at the printable margins", () => {
    const grown = resizeBox(template, "se", box, { dx: 999, dy: 999 });
    expect(grown.xMm + grown.widthMm).toBe(W - m);
    expect(grown.yMm + grown.heightMm).toBe(H - m);
    const shifted = resizeBox(template, "nw", box, { dx: -999, dy: -999 });
    expect(shifted.xMm).toBe(m);
    expect(shifted.yMm).toBe(m);
    expect(shifted.xMm + shifted.widthMm).toBe(20);
  });

  it("never shrinks below the minimum and keeps the far edge fixed", () => {
    expect(resizeBox(template, "e", box, { dx: -999, dy: 0 })).toMatchObject({
      xMm: 10,
      widthMm: MIN_ELEMENT_MM,
    });
    expect(resizeBox(template, "w", box, { dx: 999, dy: 0 })).toMatchObject({
      xMm: 20 - MIN_ELEMENT_MM,
      widthMm: MIN_ELEMENT_MM,
    });
  });

  it("changes one axis only for edge handles", () => {
    expect(resizeBox(template, "s", box, { dx: 50, dy: 2 })).toEqual({
      ...box,
      heightMm: 10,
    });
  });

  it("keeps the aspect ratio on corners and stays inside the margins", () => {
    const grown = resizeBox(template, "se", box, {
      dx: 5,
      dy: 0,
      keepAspect: true,
    });
    expect(grown.widthMm).toBe(15);
    expect(grown.widthMm / grown.heightMm).toBeCloseTo(10 / 8, 1);
    const huge = resizeBox(template, "se", box, {
      dx: 999,
      dy: 999,
      keepAspect: true,
    });
    expect(huge.xMm + huge.widthMm).toBeLessThanOrEqual(W - m);
    expect(huge.yMm + huge.heightMm).toBeLessThanOrEqual(H - m);
    expect(huge.widthMm / huge.heightMm).toBeCloseTo(10 / 8, 1);
  });
});

describe("clampEdit", () => {
  const [first] = template.elements;
  it("clamps a typed position and size instead of refusing them", () => {
    const element = { ...first, xMm: 5, yMm: 5, widthMm: 10, heightMm: 5 };
    expect(clampEdit(template, element, { xMm: 999 })).toMatchObject({
      xMm: W - m - 10,
    });
    expect(clampEdit(template, element, { widthMm: 999 })).toEqual({
      widthMm: W - m - 5,
      heightMm: 5,
    });
    expect(clampEdit(template, element, { fontSizeMm: 4 } as never)).toEqual({
      fontSizeMm: 4,
    });
  });
});

describe("clampSize", () => {
  it("limits to the room left inside the margins and to the minimum", () => {
    const element = { xMm: 30, yMm: 10, widthMm: 5, heightMm: 5 };
    expect(clampSize(template, element, 999, 0)).toEqual({
      widthMm: W - m - 30,
      heightMm: MIN_ELEMENT_MM,
    });
  });
});
