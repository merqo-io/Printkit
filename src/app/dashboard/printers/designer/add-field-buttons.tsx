"use client";

import { MAX_CUSTOM_TEXTS, type StickerTemplate } from "@/lib/sticker-template";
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
  const textCount = template.elements.filter((e) => e.kind === "text").length;
  const textFull = textCount >= MAX_CUSTOM_TEXTS;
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
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={textFull}
        title={
          textFull
            ? `A sticker can hold at most ${MAX_CUSTOM_TEXTS} custom text lines. Remove one to add another.`
            : "Add your own text"
        }
        aria-describedby={textFull ? "text-cap-note" : undefined}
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
            kind: "text",
            text: "Text",
            ...findFreeSpot(template, widthMm, heightMm),
            widthMm,
            heightMm,
            fontSizeMm: 3,
            bold: false,
            align: "left",
          });
        }}
      >
        + Text
      </Button>
      {textFull && (
        <p id="text-cap-note" className="text-muted-foreground w-full text-xs">
          A sticker can hold at most {MAX_CUSTOM_TEXTS} custom text lines.
          Remove one to add another.
        </p>
      )}
    </div>
  );
}
