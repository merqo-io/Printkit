import { MAX_CUSTOM_TEXTS, type StickerTemplate } from "@/lib/sticker-template";
import { findOpenSpot } from "./sticker-move";

type Element = StickerTemplate["elements"][number];
type FieldName = Extract<Element, { kind: "field" }>["field"];

// queue_position stays a valid field type so saved designs keep rendering; it is just no longer offered.
const fields: FieldName[] = [
  "order_number",
  "customer_name",
  "item_name",
  "item_options",
  "unit_position",
  "booth_name",
];

export function addableFields(template: StickerTemplate): FieldName[] {
  return fields.filter(
    (field) =>
      !template.elements.some(
        (element) => element.kind === "field" && element.field === field,
      ),
  );
}

// A text box shrinks through these sizes to squeeze into a crowded label before it is allowed to overlap.
// The narrowest width still shows the default word on one line.
// The shortest is the least that holds one line of 3 mm text at 203 dpi, so a new box can always be saved.
const TEXT_HEIGHTS_MM = [6, 4, 3.8];
const TEXT_NARROW_WIDTHS_MM = [20, 10];

function defaultBox(
  template: StickerTemplate,
  heightsMm = [6],
  narrowerWidthsMm: number[] = [],
) {
  const { marginMm: m } = template;
  const fullWidthMm = Math.min(30, template.widthMm - 2 * m);
  // Every height is tried at one width before the next narrower one.
  const sizes = [fullWidthMm, ...narrowerWidthsMm].flatMap((w) =>
    heightsMm.map((h) => ({
      widthMm: Math.min(w, fullWidthMm),
      heightMm: Math.min(h, template.heightMm - 2 * m),
    })),
  );
  let box = { xMm: m, yMm: m, ...sizes[0] };
  for (const size of sizes) {
    const spot = findOpenSpot(template, size.widthMm, size.heightMm);
    if (spot) {
      box = { ...spot, ...size };
      break;
    }
  }
  return {
    ...box,
    fontSizeMm: Math.min(3, box.heightMm),
    bold: false,
    align: "left" as const,
  };
}

// On a narrow label the sample booth name wraps onto a second line.
function fieldHeightsMm(template: StickerTemplate, field: FieldName) {
  const narrow = template.widthMm - 2 * template.marginMm < 24;
  return [field === "booth_name" && narrow ? 8 : 6];
}

export function newFieldElement(
  template: StickerTemplate,
  field: FieldName,
): Element {
  return {
    id: crypto.randomUUID(),
    kind: "field",
    field,
    ...defaultBox(template, fieldHeightsMm(template, field)),
  };
}

export function newTextElement(template: StickerTemplate): Element {
  return {
    id: crypto.randomUUID(),
    kind: "text",
    text: "Text",
    ...defaultBox(template, TEXT_HEIGHTS_MM, TEXT_NARROW_WIDTHS_MM),
  };
}

export const textFullReason = `A sticker can hold at most ${MAX_CUSTOM_TEXTS} custom text lines. Remove one to add another.`;

export function isTextFull(template: StickerTemplate) {
  return (
    template.elements.filter((e) => e.kind === "text").length >=
    MAX_CUSTOM_TEXTS
  );
}
