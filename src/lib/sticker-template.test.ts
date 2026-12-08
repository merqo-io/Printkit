import { describe, expect, it } from "vitest";
import {
  defaultStickerTemplate,
  stickerTemplateSchema,
} from "./sticker-template";

describe("logo cap", () => {
  const logoAt = (n: number) => ({
    id: `20000000-0000-4000-8000-00000000010${n}`,
    kind: "logo" as const,
    path: "20000000-0000-4000-8000-000000000002/20000000-0000-4000-8000-000000000003/20000000-0000-4000-8000-000000000004.png",
    xMm: 3,
    yMm: 3,
    widthMm: 5,
    heightMm: 5,
  });
  it("allows 4 logos and rejects 5", () => {
    const withLogos = (count: number) => ({
      ...defaultStickerTemplate,
      elements: Array.from({ length: count }, (_, n) => logoAt(n)),
    });
    expect(stickerTemplateSchema.safeParse(withLogos(4)).success).toBe(true);
    expect(stickerTemplateSchema.safeParse(withLogos(5)).success).toBe(false);
  });
});

describe("sticker templates", () => {
  it("accepts the 40 mm across by 60 mm feed default", () => {
    expect(stickerTemplateSchema.parse(defaultStickerTemplate)).toMatchObject({
      widthMm: 40,
      heightMm: 60,
    });
  });
  it("rejects fields outside the printable margin", () => {
    const first = defaultStickerTemplate.elements[0];
    expect(
      stickerTemplateSchema.safeParse({
        ...defaultStickerTemplate,
        elements: [{ ...first, xMm: 30 }],
      }).success,
    ).toBe(false);
  });
  it("rejects repeated IDs and invalid dimensions", () => {
    const first = defaultStickerTemplate.elements[0];
    expect(
      stickerTemplateSchema.safeParse({
        ...defaultStickerTemplate,
        elements: [first, first],
      }).success,
    ).toBe(false);
    expect(
      stickerTemplateSchema.safeParse({
        ...defaultStickerTemplate,
        widthMm: NaN,
      }).success,
    ).toBe(false);
  });
  it("accepts only a bucket storage path, not an external logo URL", () => {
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
      stickerTemplateSchema.safeParse({
        ...defaultStickerTemplate,
        elements: [logo],
      }).success,
    ).toBe(true);
    expect(
      stickerTemplateSchema.safeParse({
        ...defaultStickerTemplate,
        elements: [{ ...logo, path: "https://example.invalid/logo.png" }],
      }).success,
    ).toBe(false);
  });
});

describe("custom text elements", () => {
  const textAt = (n: number, over: Record<string, unknown> = {}) => ({
    id: `30000000-0000-4000-8000-00000000010${n}`,
    kind: "text" as const,
    text: "Thank you!",
    xMm: 3,
    yMm: 3,
    widthMm: 20,
    heightMm: 5,
    fontSizeMm: 3,
    bold: false,
    align: "left" as const,
    ...over,
  });
  const parse = (...elements: unknown[]) =>
    stickerTemplateSchema.safeParse({ ...defaultStickerTemplate, elements });
  it("accepts and trims valid text", () => {
    const result = parse(textAt(1, { text: "  Less sugar = ask staff " }));
    expect(result.success).toBe(true);
    expect(result.data?.elements[0]).toMatchObject({
      text: "Less sugar = ask staff",
    });
  });
  it("rejects empty and whitespace-only text", () => {
    expect(parse(textAt(1, { text: "" })).success).toBe(false);
    expect(parse(textAt(1, { text: "   " })).success).toBe(false);
  });
  it("enforces the 80 character limit", () => {
    expect(parse(textAt(1, { text: "a".repeat(80) })).success).toBe(true);
    expect(parse(textAt(1, { text: "a".repeat(81) })).success).toBe(false);
  });
  it("rejects control characters including newlines", () => {
    expect(parse(textAt(1, { text: "a\nb" })).success).toBe(false);
    expect(parse(textAt(1, { text: "a\u0000b" })).success).toBe(false);
  });
  it("allows 5 text elements and rejects 6", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, n) => textAt(n));
    expect(parse(...many(5)).success).toBe(true);
    expect(parse(...many(6)).success).toBe(false);
  });
  it("still parses templates saved before text elements existed", () => {
    expect(
      stickerTemplateSchema.safeParse(defaultStickerTemplate).success,
    ).toBe(true);
  });
});

describe("hidden and locked flags", () => {
  it("parses old templates and keeps explicit flags", () => {
    const first = defaultStickerTemplate.elements[0];
    const result = stickerTemplateSchema.safeParse({
      ...defaultStickerTemplate,
      elements: [{ ...first, hidden: true, locked: true }],
    });
    expect(result.success).toBe(true);
    expect(result.data?.elements[0]).toMatchObject({
      hidden: true,
      locked: true,
    });
    const old = stickerTemplateSchema.parse(defaultStickerTemplate);
    expect(old.elements[0]).not.toHaveProperty("hidden");
  });
  it("rejects non-boolean flags", () => {
    const first = defaultStickerTemplate.elements[0];
    expect(
      stickerTemplateSchema.safeParse({
        ...defaultStickerTemplate,
        elements: [{ ...first, hidden: "yes" }],
      }).success,
    ).toBe(false);
  });
});
