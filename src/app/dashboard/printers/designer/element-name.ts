import type { StickerTemplate } from "@/lib/sticker-template";
import { names } from "./sticker-content";

type Element = StickerTemplate["elements"][number];

export function elementName(element: Element): string {
  if (element.kind === "field") return names[element.field];
  return element.kind === "text" ? "Text" : "Logo";
}

const LABEL_PREVIEW_CHARS = 20;

/** Accessible name that tells custom texts apart. Other layers keep their field name. */
export function layerLabel(element: Element): string {
  if (element.kind !== "text") return elementName(element);
  const preview = element.text.slice(0, LABEL_PREVIEW_CHARS);
  return `Text "${preview}${element.text.length > LABEL_PREVIEW_CHARS ? "..." : ""}"`;
}

/** Why a layer cannot be deleted right now, or "" when it can. */
export function deleteBlockedReason(element: Element, count: number): string {
  if (count < 2) return removeBlockedReason(element.kind);
  return element.locked ? "Unlock to delete" : "";
}

/** Screen-reader suffix for a layer row's hidden and locked state. */
export function layerState(element: Element): string {
  return `${element.hidden ? " (hidden)" : ""}${element.locked ? " (locked)" : ""}`;
}

export function removeBlockedReason(kind: Element["kind"]): string {
  return `The sticker needs at least one item. Add another before removing this ${
    kind === "logo" ? "logo" : "field"
  }.`;
}
