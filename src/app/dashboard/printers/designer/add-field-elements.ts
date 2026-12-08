import { MAX_CUSTOM_TEXTS, type StickerTemplate } from "@/lib/sticker-template";
import { findFreeSpot } from "./sticker-move";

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

function defaultBox(template: StickerTemplate) {
  const widthMm = Math.min(30, template.widthMm - 2 * template.marginMm);
  const heightMm = Math.min(6, template.heightMm - 2 * template.marginMm);
  return {
    ...findFreeSpot(template, widthMm, heightMm),
    widthMm,
    heightMm,
    fontSizeMm: 3,
    bold: false,
    align: "left" as const,
  };
}

export function newFieldElement(
  template: StickerTemplate,
  field: FieldName,
): Element {
  return {
    id: crypto.randomUUID(),
    kind: "field",
    field,
    ...defaultBox(template),
  };
}

export function newTextElement(template: StickerTemplate): Element {
  return {
    id: crypto.randomUUID(),
    kind: "text",
    text: "Text",
    ...defaultBox(template),
  };
}

export const textFullReason = `A sticker can hold at most ${MAX_CUSTOM_TEXTS} custom text lines. Remove one to add another.`;

export function isTextFull(template: StickerTemplate) {
  return (
    template.elements.filter((e) => e.kind === "text").length >=
    MAX_CUSTOM_TEXTS
  );
}
