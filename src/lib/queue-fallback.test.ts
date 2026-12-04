import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createServiceClient: vi.fn() }));

import { payloadPositiveInt } from "./print-job-payload";
import { withQueueFallback } from "./render-sticker-label";
import {
  defaultStickerTemplate,
  landscape50x30StickerTemplate,
  stickerTemplateSchema,
  type StickerTemplate,
} from "./sticker-template";

const fullLabel: StickerTemplate = {
  version: 1,
  widthMm: 40,
  heightMm: 60,
  marginMm: 3,
  elements: [
    {
      id: "30000000-0000-4000-8000-000000000001",
      kind: "field",
      field: "item_name",
      xMm: 3,
      yMm: 3,
      widthMm: 34,
      heightMm: 54,
      fontSizeMm: 3,
      bold: false,
      align: "left",
    },
  ],
};

const logoBlocked: StickerTemplate = {
  ...fullLabel,
  elements: [
    {
      id: "30000000-0000-4000-8000-000000000009",
      kind: "logo",
      path: "20000000-0000-4000-8000-000000000002/20000000-0000-4000-8000-000000000003/20000000-0000-4000-8000-000000000004.png",
      xMm: 3,
      yMm: 3,
      widthMm: 34,
      heightMm: 54,
    },
  ],
};

function anyOverlap(template: StickerTemplate): boolean {
  const boxes = template.elements;
  return boxes.some((a, i) =>
    boxes
      .slice(i + 1)
      .some(
        (b) =>
          a.xMm < b.xMm + b.widthMm &&
          b.xMm < a.xMm + a.widthMm &&
          a.yMm < b.yMm + b.heightMm &&
          b.yMm < a.yMm + a.heightMm,
      ),
  );
}

function hasQueue(template: StickerTemplate): boolean {
  return template.elements.some(
    (e) => e.kind === "field" && e.field === "queue_position",
  );
}

describe("withQueueFallback geometry", () => {
  it.each([
    ["40x60 default", defaultStickerTemplate],
    ["50x30 default", landscape50x30StickerTemplate],
    ["a design that fills the label", fullLabel],
  ])("adds a queue slot that overlaps nothing on %s", (_name, template) => {
    expect(anyOverlap(template)).toBe(false);
    const result = withQueueFallback(template, 7);
    expect(hasQueue(result)).toBe(true);
    expect(anyOverlap(result)).toBe(false);
    expect(stickerTemplateSchema.safeParse(result).success).toBe(true);
  });

  it("leaves the design alone when a logo blocks every slot", () => {
    expect(withQueueFallback(logoBlocked, 7)).toBe(logoBlocked);
  });

  it("does nothing without a queue number or when the design has its own queue field", () => {
    expect(withQueueFallback(defaultStickerTemplate, null)).toBe(
      defaultStickerTemplate,
    );
    const withOwn = withQueueFallback(defaultStickerTemplate, 3);
    expect(withQueueFallback(withOwn, 3)).toBe(withOwn);
  });
});

describe("payloadPositiveInt", () => {
  it.each([
    [{ q: 4 }, 4],
    [{ q: 0 }, null],
    [{ q: -2 }, null],
    [{ q: 1.5 }, null],
    [{ q: "4" }, null],
    [{}, null],
    [null, null],
    [[4], null],
  ])("reads %j as %j", (payload, expected) => {
    expect(payloadPositiveInt(payload, "q")).toBe(expected);
  });
});
