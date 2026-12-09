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

  it("rejects greys and other fills", () => {
    expect(parse({ color: "grey" }).success).toBe(false);
    expect(parse({ fill: "white" }).success).toBe(false);
  });
});
