import { useLeaveGuard } from "@merqo/ui";
import { useEffect } from "react";
import type { StickerTemplate } from "@/lib/sticker-template";

// The booth picker sits in the page header, outside the designer that knows
// about unsaved edits, so the designer hands its question over here.
let ask: () => boolean = () => true;

export function setLeaveConfirm(next: () => boolean) {
  ask = next;
  return () => {
    ask = () => true;
  };
}

export const confirmLeave = () => ask();

// These flags mean the same when false as when missing.
const OPTIONAL_FLAGS = ["hidden", "locked", "italic", "underline"];

// An edit passes through the schema, which reorders keys, so keys are sorted.
const content = (template: StickerTemplate) =>
  JSON.stringify(template, (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key, v]) => v !== false || !OPTIONAL_FLAGS.includes(key))
        .sort(([a], [b]) => a.localeCompare(b)),
    );
  });

export function useUnsavedGuard(
  canSave: boolean,
  template: StickerTemplate,
  saved: StickerTemplate,
  /** Work on its way into the design: an upload, or text still being typed. */
  pending: boolean,
) {
  // Compared by content, so undoing back to the saved design asks nothing.
  const confirm = useLeaveGuard(
    canSave && (pending || content(template) !== content(saved)),
    "Your label changes are not saved. Leave without saving?",
  );
  useEffect(() => setLeaveConfirm(confirm), [confirm]);
}
