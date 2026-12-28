import { describe, expect, it } from "vitest";
import { fitElementsToSize, fitTemplateToSize } from "./sticker-fit";
import {
  defaultStickerTemplate,
  MIN_FONT_MM,
  stickerTemplateSchema,
  type StickerTemplate,
} from "./sticker-template";

const logoPath =
  "10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000002/30000000-0000-4000-8000-000000000003.png";

const valid = (template: StickerTemplate) =>
  stickerTemplateSchema.safeParse(template).success;

describe("fitTemplateToSize", () => {
  it("turns the 40x60 default into a valid 50x30 template", () => {
    const fitted = fitTemplateToSize(defaultStickerTemplate, 50, 30);
    expect(fitted.widthMm).toBe(50);
    expect(fitted.heightMm).toBe(30);
    expect(valid(fitted)).toBe(true);
  });

  it("scales positions by the ratio of the printable areas", () => {
    const fitted = fitTemplateToSize(defaultStickerTemplate, 80, 120);
    const first = fitted.elements[0];
    expect(first.xMm).toBeCloseTo(2, 1);
    expect(first.widthMm).toBeCloseTo(35 * (76 / 36), 1);
    expect(first.yMm).toBeCloseTo(2 + (40 - 2) * (116 / 56), 1);
    expect(valid(fitted)).toBe(true);
  });

  it("scales text by the smaller ratio so it stays inside its box", () => {
    const fitted = fitTemplateToSize(defaultStickerTemplate, 50, 30);
    const scaled = fitted.elements[0];
    expect(scaled.kind === "field" && scaled.fontSizeMm).toBeCloseTo(
      9.5 * Math.min(46 / 36, 26 / 56),
      1,
    );
  });

  it("floors at 1 mm, not 1.5 mm", () => {
    const tiny = fitTemplateToSize(
      {
        ...defaultStickerTemplate,
        elements: [
          { ...defaultStickerTemplate.elements[0], fontSizeMm: 1.2 },
        ] as StickerTemplate["elements"],
      },
      20,
      4,
    );
    const only = tiny.elements[0];
    expect(only.kind === "field" && only.fontSizeMm).toBeLessThan(1.5);
    expect(only.kind === "field" && only.fontSizeMm).toBeGreaterThanOrEqual(1);
  });

  it("clamps font size to the schema minimum and maximum", () => {
    const small = fitTemplateToSize(defaultStickerTemplate, 20, 20);
    for (const element of small.elements)
      if (element.kind === "field")
        expect(element.fontSizeMm).toBeGreaterThanOrEqual(MIN_FONT_MM);
    const big = fitTemplateToSize(
      {
        ...defaultStickerTemplate,
        elements: [
          { ...defaultStickerTemplate.elements[0], fontSizeMm: 25 },
        ] as StickerTemplate["elements"],
      },
      200,
      500,
    );
    const only = big.elements[0];
    expect(only.kind === "field" && only.fontSizeMm).toBe(30);
    expect(valid(big)).toBe(true);
  });

  it("keeps a logo's aspect ratio inside its scaled box", () => {
    const template: StickerTemplate = {
      ...defaultStickerTemplate,
      elements: [
        {
          id: "40000000-0000-4000-8000-000000000004",
          kind: "logo",
          path: logoPath,
          xMm: 4,
          yMm: 4,
          widthMm: 20,
          heightMm: 10,
        },
      ],
    };
    const fitted = fitTemplateToSize(template, 100, 60);
    const logo = fitted.elements[0];
    expect(logo.widthMm / logo.heightMm).toBeCloseTo(2, 1);
    expect(logo.widthMm).toBeLessThanOrEqual(20 * (96 / 36) + 0.01);
    expect(logo.heightMm).toBeLessThanOrEqual(10.01);
    expect(valid(fitted)).toBe(true);
  });

  it("never lets rounding push an element past the margin", () => {
    for (const [w, h] of [
      [43, 37],
      [57.3, 31.7],
      [20, 20],
      [200, 500],
      [33.3, 77.7],
    ])
      expect(valid(fitTemplateToSize(defaultStickerTemplate, w, h))).toBe(true);
  });

  it("keeps ids and the margin", () => {
    const fitted = fitTemplateToSize(defaultStickerTemplate, 50, 30);
    expect(fitted.marginMm).toBe(2);
    expect(fitted.elements.map((e) => e.id)).toEqual(
      defaultStickerTemplate.elements.map((e) => e.id),
    );
  });
});

describe("fitTemplateToSize with custom text", () => {
  it("scales a text element like a field and keeps the template valid", () => {
    const text = {
      id: "30000000-0000-4000-8000-000000000001",
      kind: "text" as const,
      text: "Thank you!",
      xMm: 3,
      yMm: 3,
      widthMm: 34,
      heightMm: 8,
      fontSizeMm: 5,
      bold: false,
      align: "left" as const,
    };
    const fitted = fitTemplateToSize(
      { ...defaultStickerTemplate, elements: [text] },
      80,
      120,
    );
    expect(fitted.elements[0]).toMatchObject({
      kind: "text",
      text: "Thank you!",
    });
    expect(stickerTemplateSchema.safeParse(fitted).success).toBe(true);
  });
});

describe("fitted sizes against the schema's exact comparisons", () => {
  const tenths = (from: number, to: number, step: number) =>
    Array.from(
      { length: Math.floor((to - from) / step) + 1 },
      (_, i) => (from + i * step) / 10,
    );
  const fine = tenths(200, 1200, 1);
  const coarse = tenths(200, 1200, 73);
  const sizes = [
    ...fine.flatMap((w) => coarse.map((h) => [w, h])),
    ...coarse.flatMap((w) => fine.map((h) => [w, h])),
  ];

  it("accepts the rescaled default at every size", () => {
    const rejected = sizes.filter(
      ([w, h]) => !valid(fitTemplateToSize(defaultStickerTemplate, w, h)),
    );
    expect(rejected).toEqual([]);
    expect(valid(fitTemplateToSize(defaultStickerTemplate, 31.2, 60))).toBe(
      true,
    );
  }, 60_000);

  it("accepts the auto-fitted default at every size", () => {
    const rejected = sizes.filter(
      ([widthMm, heightMm]) =>
        !valid(
          fitElementsToSize({ ...defaultStickerTemplate, widthMm, heightMm }),
        ),
    );
    expect(rejected).toEqual([]);
  }, 60_000);

  it("accepts an edge-to-edge box at every size and margin", () => {
    const [element] = defaultStickerTemplate.elements;
    const rejected = [0.3, 2, 3].flatMap((m) => {
      const template: StickerTemplate = {
        ...defaultStickerTemplate,
        marginMm: m,
        elements: [
          {
            ...element,
            xMm: m,
            yMm: m,
            widthMm: 40 - 2 * m,
            heightMm: 60 - 2 * m,
          },
        ],
      };
      return fine
        .filter((size) => !valid(fitTemplateToSize(template, size, size)))
        .map((size) => [m, size]);
    });
    expect(rejected).toEqual([]);
  }, 60_000);

  it("pulls in a box that is past the margin only by float error", () => {
    const [element] = defaultStickerTemplate.elements;
    const template: StickerTemplate = {
      ...defaultStickerTemplate,
      widthMm: 31.2,
      elements: [{ ...element, xMm: 2, widthMm: 27.200000000000003 }],
    };
    expect(valid(template)).toBe(false);
    const fitted = fitElementsToSize(template);
    expect(valid(fitted)).toBe(true);
    expect(fitted.elements[0].widthMm).toBeCloseTo(27.2, 5);
  });
});
