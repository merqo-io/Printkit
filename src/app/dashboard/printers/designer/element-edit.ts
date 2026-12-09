import { MIN_FONT_MM, type StickerTemplate } from "@/lib/sticker-template";

type Element = StickerTemplate["elements"][number];

export { MIN_FONT_MM };
// Under this the thermal head has too few dots per glyph to stay legible.
export const LEGIBLE_FONT_MM = 1.5;
export const MAX_FONT_MM = 30;
export const FONT_STEP_MM = 0.1;

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Next font size one step up or down, held to the range the schema accepts. */
export function stepFontSize(current: number, direction: 1 | -1): number {
  return round1(
    Math.min(
      MAX_FONT_MM,
      Math.max(MIN_FONT_MM, current + direction * FONT_STEP_MM),
    ),
  );
}

export type StickerAlignment =
  "left" | "center" | "right" | "top" | "middle" | "bottom";

/**
 * Position that places the element against the sticker's printable area
 * (inside the margins), or centres it. Only the moved axis is returned.
 */
export function alignOnSticker(
  template: StickerTemplate,
  element: Element,
  alignment: StickerAlignment,
): { xMm: number } | { yMm: number } {
  const m = template.marginMm;
  switch (alignment) {
    case "left":
      return { xMm: round1(m) };
    case "right":
      return { xMm: round1(template.widthMm - m - element.widthMm) };
    case "center":
      return { xMm: round1((template.widthMm - element.widthMm) / 2) };
    case "top":
      return { yMm: round1(m) };
    case "bottom":
      return { yMm: round1(template.heightMm - m - element.heightMm) };
    case "middle":
      return { yMm: round1((template.heightMm - element.heightMm) / 2) };
  }
}
