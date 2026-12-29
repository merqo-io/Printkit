import { describe, expect, it } from "vitest";
import { defaultStickerTemplate } from "./sticker-template";
import { renderStickerTemplate } from "./render-sticker-template";
import { mmToPx } from "./label-raster";

describe("sticker template rendering", () => {
  it("renders the full sample to a monochrome PNG", () => {
    const result = renderStickerTemplate(defaultStickerTemplate, {
      order_number: "#001",
      unit_position: "1 / 3",
      item_name: "Kopi",
      item_options: "O (black)\nHot\nNormal sugar",
      customer_name: "Alex",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.png.subarray(1, 4).toString()).toBe("PNG");
  });
  it("reports the exact field when preparation text cannot fit", () => {
    const result = renderStickerTemplate(defaultStickerTemplate, {
      item_options: "verylongunbreakableoption".repeat(20),
    });
    expect(result).toEqual({
      ok: false,
      error: "text_overflow",
      elementId: defaultStickerTemplate.elements[3].id,
    });
  });
  it("wraps unspaced multilingual text when the field can hold it", () => {
    const element = {
      ...defaultStickerTemplate.elements[3],
      widthMm: 20,
      heightMm: 23,
    };
    const result = renderStickerTemplate(
      { ...defaultStickerTemplate, elements: [element] },
      { item_options: "无糖少冰燕麦奶加珍珠" },
    );
    expect(result.ok).toBe(true);
  });
  it("skips a logo with no decoded image instead of failing", () => {
    const logo = {
      id: "20000000-0000-4000-8000-000000000001",
      kind: "logo",
      path: "20000000-0000-4000-8000-000000000002/20000000-0000-4000-8000-000000000003/20000000-0000-4000-8000-000000000004.png",
      xMm: 3,
      yMm: 3,
      widthMm: 10,
      heightMm: 10,
    };
    expect(
      renderStickerTemplate({ ...defaultStickerTemplate, elements: [logo] }, {})
        .ok,
    ).toBe(true);
  });
  it("scales the design to fit a larger label, centered", () => {
    const result = renderStickerTemplate(
      defaultStickerTemplate,
      { order_number: "#001" },
      203,
      { overflow: "fit", fitTo: { widthMm: 100, heightMm: 60 } },
    );
    expect(result.ok && result.png.readUInt32BE(16)).toBe(mmToPx(100, 203));
    expect(result.ok && result.png.readUInt32BE(20)).toBe(mmToPx(60, 203));
  });
  describe("small-text boldening", () => {
    const small = (bold: boolean, fontSizeMm: number, widthMm = 30) => ({
      ...defaultStickerTemplate,
      elements: [
        {
          ...defaultStickerTemplate.elements[3],
          bold,
          fontSizeMm,
          widthMm,
          heightMm: 10,
        },
      ],
    });
    const text = { item_options: "O (black) Normal sugar" };
    const png = (template: unknown, dpi: number) => {
      const result = renderStickerTemplate(template, text, dpi);
      if (!result.ok) throw new Error(result.error);
      return result.png;
    };
    it("prints small regular text with the bold face at 203 dpi", () => {
      expect(
        png(small(false, 2.2), 203).equals(png(small(true, 2.2), 203)),
      ).toBe(true);
    });
    it("keeps regular text regular once it prints large enough", () => {
      expect(
        png(small(false, 2.2), 300).equals(png(small(true, 2.2), 300)),
      ).toBe(false);
    });
    it("bolds regular text shrunk below the threshold by the label fit", () => {
      const fitted = (template: unknown) => {
        const result = renderStickerTemplate(template, text, 203, {
          fitTo: { widthMm: 30, heightMm: 30 },
        });
        if (!result.ok) throw new Error(result.error);
        return result.png;
      };
      expect(fitted(small(false, 4)).equals(fitted(small(true, 4)))).toBe(true);
    });
    it("falls back to the regular face when the bold face would overflow", () => {
      const fits = (bold: boolean, widthMm: number) =>
        renderStickerTemplate(small(bold, 2.2, widthMm), text, 203).ok;
      let width: number | null = null;
      for (let w = 5; w < 40 && width === null; w += 0.1)
        if (!fits(true, w) && fits(false, w)) width = w;
      expect(width).not.toBeNull();
    });
    it("in fit mode keeps the regular face when only it avoids truncation", () => {
      const render = (bold: boolean, widthMm: number) => {
        const result = renderStickerTemplate(
          small(bold, 2.2, widthMm),
          text,
          203,
          {
            overflow: "fit",
          },
        );
        if (!result.ok) throw new Error(result.error);
        return result.png;
      };
      let differs = false;
      for (let w = 2; w < 30 && !differs; w += 0.1)
        differs = !render(false, w).equals(render(true, w));
      expect(differs).toBe(true);
    });
  });
});

describe("custom text elements", () => {
  const base = { ...defaultStickerTemplate, elements: [] };
  const custom = (over: Record<string, unknown> = {}) => ({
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
    ...over,
  });
  const png = (elements: unknown[]) => {
    const result = renderStickerTemplate({ ...base, elements }, {});
    if (!result.ok) throw new Error(result.error);
    return result.png;
  };
  it("draws the text, ignoring order values", () => {
    expect(png([custom()]).equals(png([custom({ text: "Hi" })]))).toBe(false);
  });
  it("applies bold and alignment", () => {
    const plain = png([custom({ fontSizeMm: 6 })]);
    expect(plain.equals(png([custom({ fontSizeMm: 6, bold: true })]))).toBe(
      false,
    );
    expect(plain.equals(png([custom({ fontSizeMm: 6, align: "right" })]))).toBe(
      false,
    );
  });
  it("reports a custom text that cannot fit", () => {
    const tiny = custom({ text: "word ".repeat(15), heightMm: 3 });
    expect(renderStickerTemplate({ ...base, elements: [tiny] }, {})).toEqual({
      ok: false,
      error: "text_overflow",
      elementId: tiny.id,
    });
  });
  it("truncates instead of failing in fit mode", () => {
    const tiny = custom({ text: "word ".repeat(15), heightMm: 3 });
    const result = renderStickerTemplate(
      { ...base, elements: [tiny] },
      {},
      203,
      {
        overflow: "fit",
      },
    );
    expect(result.ok).toBe(true);
  });
});

describe("hidden and locked elements", () => {
  const field = defaultStickerTemplate.elements[0];
  const render = (elements: unknown[]) => {
    const result = renderStickerTemplate(
      { ...defaultStickerTemplate, elements },
      { order_number: "#001" },
    );
    if (!result.ok) throw new Error(result.error);
    return result.png;
  };
  it("does not draw a hidden element", () => {
    const drawn = render([field]);
    const hidden = render([{ ...field, hidden: true }]);
    const empty = render([{ ...field, field: "booth_name" }]);
    expect(hidden.equals(empty)).toBe(true);
    expect(hidden.equals(drawn)).toBe(false);
  });
  it("still draws a locked element", () => {
    expect(render([{ ...field, locked: true }]).equals(render([field]))).toBe(
      true,
    );
  });
});

describe("order options in a short box", () => {
  const options = (heightMm: number) => ({
    ...defaultStickerTemplate,
    elements: [
      { ...defaultStickerTemplate.elements[3], fontSizeMm: 3, heightMm },
    ],
  });
  const values = { item_options: "O (black)\nHot\nNormal sugar" };

  it("passes the designer's check with room for one line, drawn as a real order prints", () => {
    const checked = renderStickerTemplate(options(4), values);
    const printed = renderStickerTemplate(options(4), values, 203, "fit");
    if (!checked.ok || !printed.ok) throw new Error("not rendered");
    expect(checked.png.equals(printed.png)).toBe(true);
  });
  it("still rejects a box too short for one line", () => {
    expect(renderStickerTemplate(options(3), values)).toMatchObject({
      ok: false,
      error: "text_overflow",
    });
  });
});
