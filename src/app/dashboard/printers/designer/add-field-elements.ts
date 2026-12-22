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

// A text box shrinks through these heights to squeeze into a crowded label before it is allowed to overlap.
const TEXT_HEIGHTS_MM = [6, 4, 3];

function defaultBox(template: StickerTemplate, heightsMm = [6]) {
  const { marginMm: m } = template;
  const widthMm = Math.min(30, template.widthMm - 2 * m);
  const fits = heightsMm
    .map((h) => Math.min(h, template.heightMm - 2 * m))
    .map((heightMm) => ({
      heightMm,
      spot: findOpenSpot(template, widthMm, heightMm),
    }));
  const found = fits.find((f) => f.spot);
  const heightMm = found?.heightMm ?? fits[0].heightMm;
  return {
    ...(found?.spot ?? { xMm: m, yMm: m }),
    widthMm,
    heightMm,
    fontSizeMm: Math.min(3, heightMm),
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
    ...defaultBox(template, TEXT_HEIGHTS_MM),
  };
}

export const textFullReason = `A sticker can hold at most ${MAX_CUSTOM_TEXTS} custom text lines. Remove one to add another.`;

export function isTextFull(template: StickerTemplate) {
  return (
    template.elements.filter((e) => e.kind === "text").length >=
    MAX_CUSTOM_TEXTS
  );
}
