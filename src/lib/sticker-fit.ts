import { MIN_FONT_MM, type StickerTemplate } from "@/lib/sticker-template";

type Element = StickerTemplate["elements"][number];

const MIN_BOX_MM = 2;
const MAX_FONT_MM = 30;
// Absorbs float error so flooring a whole number of tenths does not lose one.
const EPSILON = 1e-9;

const round1 = (value: number) => Math.round(value * 10) / 10;
const floor1 = (value: number) => Math.floor(value * 10 + EPSILON) / 10;

/**
 * Places a box of `size` starting near `start` inside [min, max]. Rounding and
 * the schema's minimum box size can push a box past the margin, so the box is
 * shrunk by 0.1 mm, then moved back, until the end edge fits. The comparison is
 * exact because the schema's is: float error past the margin rejects a design.
 */
function fitAxis(
  start: number,
  size: number,
  min: number,
  max: number,
): [number, number] {
  let length = Math.max(MIN_BOX_MM, Math.min(round1(size), floor1(max - min)));
  let position = Math.max(min, Math.min(round1(start), max - length));
  while (position + length > max && length > MIN_BOX_MM)
    length = round1(length - 0.1);
  while (position + length > max && position > min)
    position = Math.max(min, round1(position - 0.1));
  return [position, length];
}

/**
 * Rescales a design to a new sticker size so every element keeps its place
 * relative to the printable area. Text grows or shrinks with the smaller of
 * the two ratios so it never overflows its box, and logos keep their shape.
 */
export function fitTemplateToSize(
  template: StickerTemplate,
  widthMm: number,
  heightMm: number,
): StickerTemplate {
  const m = template.marginMm;
  const rx = (widthMm - 2 * m) / (template.widthMm - 2 * m);
  const ry = (heightMm - 2 * m) / (template.heightMm - 2 * m);
  const uniform = Math.min(rx, ry);
  const maxX = widthMm - m;
  const maxY = heightMm - m;

  const elements = template.elements.map((element): Element => {
    const boxX = m + (element.xMm - m) * rx;
    const boxY = m + (element.yMm - m) * ry;
    const boxW = element.widthMm * rx;
    const boxH = element.heightMm * ry;

    if (element.kind === "logo") {
      const w = element.widthMm * uniform;
      const h = element.heightMm * uniform;
      const [xMm, widthOut] = fitAxis(boxX + (boxW - w) / 2, w, m, maxX);
      const [yMm, heightOut] = fitAxis(boxY + (boxH - h) / 2, h, m, maxY);
      return { ...element, xMm, yMm, widthMm: widthOut, heightMm: heightOut };
    }

    const [xMm, widthOut] = fitAxis(boxX, boxW, m, maxX);
    const [yMm, heightOut] = fitAxis(boxY, boxH, m, maxY);
    return {
      ...element,
      xMm,
      yMm,
      widthMm: widthOut,
      heightMm: heightOut,
      fontSizeMm: Math.min(
        MAX_FONT_MM,
        Math.max(MIN_FONT_MM, round1(element.fontSizeMm * uniform)),
      ),
    };
  });

  return { ...template, widthMm, heightMm, elements };
}

// The same comparisons as the schema, with no tolerance for float error.
const inside = (
  element: Element,
  width: number,
  height: number,
  margin: number,
) =>
  element.xMm >= margin &&
  element.yMm >= margin &&
  element.xMm + element.widthMm <= width - margin &&
  element.yMm + element.heightMm <= height - margin;

/**
 * Pulls every element that sticks out of the printable area back inside, so
 * a resize is never rejected: boxes slide inward first and only shrink when
 * they are bigger than the area. Elements already inside are left untouched,
 * and a text box never keeps a font taller than its own height. Locked
 * elements are not exempt: one left outside would get the whole template
 * rejected, so they move only when they do not fit.
 */
export function fitElementsToSize(template: StickerTemplate): StickerTemplate {
  const { widthMm, heightMm, marginMm: m } = template;
  if (m * 2 >= Math.min(widthMm, heightMm)) return template;
  const elements = template.elements.map((element): Element => {
    if (inside(element, widthMm, heightMm, m)) return element;
    const [xMm, boxW] = fitAxis(element.xMm, element.widthMm, m, widthMm - m);
    const [yMm, boxH] = fitAxis(element.yMm, element.heightMm, m, heightMm - m);
    const moved = { ...element, xMm, yMm, widthMm: boxW, heightMm: boxH };
    if (moved.kind === "logo") return moved;
    return {
      ...moved,
      fontSizeMm: Math.max(MIN_FONT_MM, Math.min(moved.fontSizeMm, boxH)),
    };
  });
  return { ...template, elements };
}
