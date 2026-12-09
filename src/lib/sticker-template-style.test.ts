import { describe, expect, it } from "vitest";
import {
  defaultStickerTemplate,
  stickerTemplateSchema,
} from "./sticker-template";

describe("text style options", () => {
  const field = {
    id: "30000000-0000-4000-8000-000000000201",
    kind: "field" as const,
    field: "order_number" as const,
    xMm: 2,
    yMm: 2,
    widthMm: 20,
    heightMm: 6,
    fontSizeMm: 3,
    bold: false,
    align: "left" as const,
  };
  const parse = (over: Record<string, unknown> = {}) =>
    stickerTemplateSchema.safeParse({
      ...defaultStickerTemplate,
      elements: [{ ...field, ...over }],
    });

  it("parses a legacy element without the style keys", () => {
    const result = parse();
    expect(result.success).toBe(true);
    expect(result.data?.elements[0]).not.toHaveProperty("italic");
  });

  it("accepts the new keys on fields and custom text", () => {
    expect(
      parse({ italic: true, underline: true, color: "white", fill: "black" })
        .success,
    ).toBe(true);
    expect(
      parse({
        kind: "text",
        text: "Hi",
        field: undefined,
        italic: true,
        color: "white",
      }).success,
    ).toBe(true);
  });

  it("rejects colour names and malformed hex", () => {
    expect(parse({ color: "grey" }).success).toBe(false);
    expect(parse({ fill: "white" }).success).toBe(false);
    expect(parse({ color: "#fff" }).success).toBe(false);
    expect(parse({ fill: "#12345g" }).success).toBe(false);
  });

  it("accepts any #rrggbb for text colour and fill, and the legacy names", () => {
    expect(parse({ color: "#1A73e8", fill: "#fbbc04" }).success).toBe(true);
    expect(parse({ color: "black", fill: "none" }).success).toBe(true);
    expect(parse({ color: "white", fill: "black" }).success).toBe(true);
  });

  it("allows 1 mm text and rejects anything smaller", () => {
    expect(parse({ fontSizeMm: 1 }).success).toBe(true);
    expect(parse({ fontSizeMm: 0.9 }).success).toBe(false);
  });
});
