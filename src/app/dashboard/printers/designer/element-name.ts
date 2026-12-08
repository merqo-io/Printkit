import type { StickerTemplate } from "@/lib/sticker-template";
import { names } from "./sticker-content";

type Element = StickerTemplate["elements"][number];

export function elementName(element: Element): string {
  if (element.kind === "field") return names[element.field];
  return element.kind === "text" ? "Text" : "Logo";
}

export function removeBlockedReason(kind: Element["kind"]): string {
  return `The sticker needs at least one item. Add another before removing this ${
    kind === "logo" ? "logo" : "field"
  }.`;
}
