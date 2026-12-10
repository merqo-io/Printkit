import { describe, expect, it } from "vitest";
import { defaultStickerTemplate } from "./sticker-template";
import { renderStickerTemplate } from "./render-sticker-template";

describe("text style rendering", () => {
  const base = { ...defaultStickerTemplate, elements: [] };
  const el = (over: Record<string, unknown> = {}) => ({
    id: "30000000-0000-4000-8000-000000000301",
    kind: "text" as const,
    text: "Hello",
    xMm: 3,
    yMm: 3,
    widthMm: 30,
    heightMm: 8,
    fontSizeMm: 5,
    bold: false,
    align: "left" as const,
    ...over,
  });
  const png = (over: Record<string, unknown>) => {
    const result = renderStickerTemplate({ ...base, elements: [el(over)] }, {});
    if (!result.ok) throw new Error(result.error);
    return result.png;
  };

  it("changes the output for italic, underline and fill", () => {
    const plain = png({});
    expect(plain.equals(png({ italic: true }))).toBe(false);
    expect(plain.equals(png({ underline: true }))).toBe(false);
    expect(plain.equals(png({ fill: "black" }))).toBe(false);
  });

  it("renders the defaults exactly like a legacy element", () => {
    expect(
      png({}).equals(
        png({ italic: false, underline: false, color: "black", fill: "none" }),
      ),
    ).toBe(true);
  });

  it("prints hex colours by luminance, matching their legacy equivalents", () => {
    expect(png({ color: "#1a73e8" }).equals(png({ color: "black" }))).toBe(
      true,
    );
    expect(
      png({ fill: "#188038", color: "#fbbc04" }).equals(
        png({ fill: "black", color: "white" }),
      ),
    ).toBe(true);
    expect(png({ fill: "#fbbc04" }).equals(png({ fill: "none" }))).toBe(true);
  });

  it("draws white text on a black fill differently from black text", () => {
    expect(
      png({ fill: "black", color: "white" }).equals(png({ fill: "black" })),
    ).toBe(false);
  });

  it("draws the fill block even when the text is empty", () => {
    const render = (fill: string) =>
      renderStickerTemplate(
        {
          ...base,
          elements: [
            {
              ...el({ fill }),
              kind: "field",
              field: "customer_name",
              text: undefined,
            },
          ],
        },
        {},
        203,
        "fit",
      );
    const filled = render("black");
    const plain = render("none");
    if (!filled.ok || !plain.ok) throw new Error("render failed");
    expect(filled.png.equals(plain.png)).toBe(false);
  });

  it("keeps a clamped, skew-covering underline inside a tight box", () => {
    const tight = { heightMm: 2.5, fontSizeMm: 2, underline: true };
    expect(png({ ...tight, italic: true }).equals(png(tight))).toBe(false);
  });

  it("anchors the underline for centred and right text", () => {
    for (const align of ["center", "right"]) {
      expect(png({ underline: true, align }).equals(png({ align }))).toBe(
        false,
      );
    }
  });
});
