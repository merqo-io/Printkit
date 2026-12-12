import type { StickerTemplate } from "@/lib/sticker-template";
import { BLACK_HEX, fillInk, textInk, toHex } from "@/lib/sticker-color";

type Field = Extract<
  StickerTemplate["elements"][number],
  { kind: "field" | "text" }
>;

function monoLook(field: Field) {
  return {
    color: textInk(field.color) === "white" ? "white" : undefined,
    backgroundColor: fillInk(field.fill) === "black" ? "black" : undefined,
  };
}

function trueLook(field: Field) {
  const hasFill = field.fill !== undefined && field.fill !== "none";
  return {
    color: toHex(field.color, BLACK_HEX),
    backgroundColor: hasFill ? toHex(field.fill, BLACK_HEX) : undefined,
  };
}

/** Stored colours show as picked; print preview shows the 1-bit result the printer produces. */
export function textLook(field: Field, printPreview: boolean) {
  return {
    fontStyle: field.italic ? "italic" : undefined,
    textDecoration: field.underline ? "underline" : undefined,
    ...(printPreview ? monoLook(field) : trueLook(field)),
  } as const;
}
