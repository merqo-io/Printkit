import { describe, expect, it } from "vitest";
import { startTemplateFor } from "./sticker-start";
import {
  defaultStickerTemplate,
  landscape50x30StickerTemplate,
  stickerTemplateSchema,
} from "./sticker-template";
import { renderStickerTemplate } from "./render-sticker-template";
import { withQueueFallback } from "./render-sticker-label";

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

// The sample text the designer's save check renders.
const SAMPLE = {
  order_number: "#001",
  customer_name: "Alex",
  item_name: "Kopi",
  item_options: "O (black)\nHot\nNormal sugar",
  unit_position: "1 / 3",
  queue_position: "Queue #4",
  booth_name: "Kopitiam Cart",
};

describe("starting designs", () => {
  const WIDTHS = [25, 30, 38, 40, 45, 50, 55, 60];
  const HEIGHTS = [20, 25, 28, 30, 31, 34, 40, 55, 60, 80, 100];

  it("can be saved as they stand at every size", () => {
    const rejected: string[] = [];
    for (const labelWidthMm of WIDTHS)
      for (const labelHeightMm of HEIGHTS) {
        const start = startTemplateFor({
          ...printer,
          labelWidthMm,
          labelHeightMm,
        });
        if (!renderStickerTemplate(start, SAMPLE).ok)
          rejected.push(`${labelWidthMm}x${labelHeightMm}`);
      }
    expect(rejected).toEqual([]);
  }, 60_000);

  it.each([
    ["portrait", defaultStickerTemplate],
    ["50x30", landscape50x30StickerTemplate],
  ])(
    "%s puts the queue at the left of the unit position's row",
    (_name, template) => {
      expect(stickerTemplateSchema.safeParse(template).success).toBe(true);
      const box = (field: string) =>
        template.elements.find((e) => e.kind === "field" && e.field === field)!;
      const queue = box("queue_position");
      const unit = box("unit_position");

      expect(queue).toMatchObject({ align: "left", xMm: template.marginMm });
      expect(queue.yMm).toBe(unit.yMm);
      expect(queue.xMm + queue.widthMm).toBeLessThanOrEqual(unit.xMm);
    },
  );

  it.each([
    ["portrait", defaultStickerTemplate],
    ["50x30", landscape50x30StickerTemplate],
  ])("%s prints nothing for an order without a queue", (_name, template) => {
    const without = {
      ...template,
      elements: template.elements.filter(
        (e) => e.kind !== "field" || e.field !== "queue_position",
      ),
    };
    const blank = renderStickerTemplate(template, {
      ...SAMPLE,
      queue_position: "",
    });
    const removed = renderStickerTemplate(without, SAMPLE);
    if (!blank.ok || !removed.ok) throw new Error("not rendered");
    expect(blank.png.equals(removed.png)).toBe(true);
  });

  it.each([
    ["portrait", defaultStickerTemplate],
    ["50x30", landscape50x30StickerTemplate],
  ])("%s gets no second queue line added", (_name, template) => {
    expect(withQueueFallback(template, 4)).toBe(template);
  });
});
