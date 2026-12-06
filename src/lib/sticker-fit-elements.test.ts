import { describe, expect, it } from "vitest";
import { fitElementsToSize } from "./sticker-fit";
import {
  defaultStickerTemplate,
  stickerTemplateSchema,
  type StickerTemplate,
} from "./sticker-template";

const logoPath =
  "10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000002/30000000-0000-4000-8000-000000000003.png";

const valid = (template: StickerTemplate) =>
  stickerTemplateSchema.safeParse(template).success;

const resized = (widthMm: number, heightMm: number): StickerTemplate => ({
  ...defaultStickerTemplate,
  widthMm,
  heightMm,
});

describe("fitElementsToSize", () => {
  it("returns elements already inside the margins unchanged", () => {
    const fitted = fitElementsToSize(resized(60, 80));
    expect(fitted.elements).toEqual(defaultStickerTemplate.elements);
  });

  it("slides elements inward before shrinking them", () => {
    const template: StickerTemplate = {
      ...defaultStickerTemplate,
      widthMm: 24,
      elements: [
        { ...defaultStickerTemplate.elements[0], xMm: 20, widthMm: 8 },
      ],
    };
    const [element] = fitElementsToSize(template).elements;
    expect(element.xMm).toBe(14);
    expect(element.widthMm).toBe(8);
    expect(valid(fitElementsToSize(template))).toBe(true);
  });

  it("shrinks an element wider than the printable area and caps its font", () => {
    const fitted = fitElementsToSize(resized(20, 20));
    expect(valid(fitted)).toBe(true);
    for (const element of fitted.elements) {
      expect(element.widthMm).toBeLessThanOrEqual(16);
      if (element.kind === "field")
        expect(element.fontSizeMm).toBeLessThanOrEqual(
          Math.max(1.5, element.heightMm),
        );
    }
  });

  it("moves logos inside too", () => {
    const logo = {
      id: "40000000-0000-4000-8000-000000000004",
      kind: "logo" as const,
      path: logoPath,
      xMm: 30,
      yMm: 40,
      widthMm: 8,
      heightMm: 8,
    };
    const fitted = fitElementsToSize({
      ...resized(25, 25),
      elements: [logo],
    });
    expect(valid(fitted)).toBe(true);
    expect(fitted.elements[0].xMm).toBe(15);
    expect(fitted.elements[0].yMm).toBe(15);
  });

  it("leaves the template alone when the margins leave no area", () => {
    const broken = { ...resized(20, 20), marginMm: 10 };
    expect(fitElementsToSize(broken)).toBe(broken);
  });
});
