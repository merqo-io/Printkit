import type { StickerTemplate } from "@/lib/sticker-template";
import { names } from "./sticker-content";

type Element = StickerTemplate["elements"][number];

export function elementName(element: Element): string {
  return element.kind === "field" ? names[element.field] : "Logo";
}

export function removeBlockedReason(kind: Element["kind"]): string {
  return `The sticker needs at least one item. Add another before removing this ${
    kind === "logo" ? "logo" : "field"
  }.`;
}
