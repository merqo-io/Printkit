import { describe, expect, it } from "vitest";
import { portraitStickerTemplate } from "@/test/fixtures/portrait-sticker-template";
import {
  clampEdit,
  clampSize,
  MIN_ELEMENT_MM,
  resizeBox,
} from "./sticker-move";

const template = portraitStickerTemplate;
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

describe("text field minimum height", () => {
  const field = { ...box, fontSizeMm: 4 };
  it("stops a drag at one line of the font size", () => {
    const shrunk = resizeBox(template, "s", field, { dx: 0, dy: -999 });
    expect(shrunk.heightMm).toBeGreaterThanOrEqual(4 * 1.25);
    expect(shrunk.heightMm).toBeLessThan(6);
  });

  it("applies to typed heights too, but not to boxes without a font", () => {
    expect(clampSize(template, { ...field }, 5, 2).heightMm).toBeGreaterThan(5);
    expect(clampSize(template, box, 5, 2).heightMm).toBe(MIN_ELEMENT_MM);
  });
});

describe("a box that starts outside the margins", () => {
  it("is brought back inside so the handle still resizes", () => {
    const outside = { xMm: 0, yMm: 0, widthMm: 10, heightMm: 8 };
    const grown = resizeBox(template, "se", outside, { dx: 5, dy: 5 });
    expect(grown.xMm).toBe(m);
    expect(grown.yMm).toBe(m);
    expect(grown.widthMm).toBe(15);
    expect(grown.heightMm).toBe(13);
    const far = { xMm: W, yMm: H, widthMm: 10, heightMm: 8 };
    const shrunk = resizeBox(template, "nw", far, { dx: 3, dy: 3 });
    expect(shrunk.xMm + shrunk.widthMm).toBeLessThanOrEqual(W - m);
    expect(shrunk.widthMm).toBe(7);
  });
});

describe("clampEdit", () => {
  const [first] = template.elements;
  it("clamps a typed position and size instead of refusing them", () => {
    const element = { ...first, xMm: 5, yMm: 5, widthMm: 10, heightMm: 12 };
    expect(clampEdit(template, element, { xMm: 999 })).toMatchObject({
      xMm: W - m - 10,
    });
    expect(clampEdit(template, element, { widthMm: 999 })).toEqual({
      widthMm: W - m - 5,
      heightMm: 12,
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
