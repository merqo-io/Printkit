"use client";

import type { StickerTemplate } from "@/lib/sticker-template";
import { Button } from "@merqo/ui/primitives";
import { names } from "./sticker-content";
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

export function AddFieldButtons({
  template,
  onAdd,
}: {
  template: StickerTemplate;
  onAdd: (element: Element) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {addableFields(template).map((field) => (
        <Button
          key={field}
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const widthMm = Math.min(
              30,
              template.widthMm - 2 * template.marginMm,
            );
            const heightMm = Math.min(
              6,
              template.heightMm - 2 * template.marginMm,
            );
            onAdd({
              id: crypto.randomUUID(),
              kind: "field",
              field,
              ...findFreeSpot(template, widthMm, heightMm),
              widthMm,
              heightMm,
              fontSizeMm: 3,
              bold: false,
              align: "left",
            });
          }}
        >
          Add {names[field]}
        </Button>
      ))}
    </div>
  );
}
