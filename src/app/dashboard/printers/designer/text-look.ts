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

// Light text with no fill is white-on-white on the canvas; a faint halo keeps it findable.
// eslint-disable-next-line no-restricted-syntax -- a fixed dark halo for white text, not a theme colour
const LIGHT_TEXT_HALO = "0 0 1px rgb(0 0 0 / 0.7), 0 0 3px rgb(0 0 0 / 0.35)";

function trueLook(field: Field) {
  const hasFill = field.fill !== undefined && field.fill !== "none";
  const light = textInk(field.color) === "white";
  return {
    color: toHex(field.color, BLACK_HEX),
    backgroundColor: hasFill ? toHex(field.fill, BLACK_HEX) : undefined,
    textShadow: light && !hasFill ? LIGHT_TEXT_HALO : undefined,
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
