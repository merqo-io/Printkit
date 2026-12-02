import { describe, expect, it } from "vitest";
import { startTemplateFor } from "./sticker-start";
import {
  defaultStickerTemplate,
  landscape50x30StickerTemplate,
  stickerTemplateSchema,
} from "./sticker-template";
import { renderStickerTemplate } from "./render-sticker-template";

const printer = {
  connector: "cloud_poll",
  labelWidthMm: 50,
  labelHeightMm: 30,
};

describe("startTemplateFor", () => {
  it("uses the default with no printer or for Feie", () => {
    expect(startTemplateFor()).toBe(defaultStickerTemplate);
    expect(startTemplateFor({ ...printer, connector: "vendor_cloud" })).toBe(
      defaultStickerTemplate,
    );
  });
  it("uses the default for unusable sizes", () => {
    for (const labelWidthMm of [0, -5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(startTemplateFor({ ...printer, labelWidthMm })).toBe(
        defaultStickerTemplate,
      );
    expect(startTemplateFor({ ...printer, labelHeightMm: 0 })).toBe(
      defaultStickerTemplate,
    );
  });
  it("uses the landscape preset for 50x30", () => {
    expect(startTemplateFor(printer)).toEqual(landscape50x30StickerTemplate);
  });
  it("fits the default to other sizes", () => {
    const result = startTemplateFor({
      ...printer,
      labelWidthMm: 60,
      labelHeightMm: 40,
    });
    expect([result.widthMm, result.heightMm]).toEqual([60, 40]);
    expect(stickerTemplateSchema.safeParse(result).success).toBe(true);
  });
  it("falls back to the default when the fitted design is invalid", () => {
    expect(
      startTemplateFor({ ...printer, labelWidthMm: 5, labelHeightMm: 5 }),
    ).toBe(defaultStickerTemplate);
  });
});

describe("landscape 50x30 preset", () => {
  it("is valid and renders the worst-case sample without text_overflow", () => {
    expect(
      stickerTemplateSchema.safeParse(landscape50x30StickerTemplate).success,
    ).toBe(true);
    const result = renderStickerTemplate(landscape50x30StickerTemplate, {
      order_number: "#001",
      customer_name: "Alex",
      item_name: "Kopi",
      item_options: "O (black)\nHot\nNormal sugar",
      unit_position: "1 / 3",
      booth_name: "Kopitiam Cart",
    });
    expect(result.ok).toBe(true);
  });
});
