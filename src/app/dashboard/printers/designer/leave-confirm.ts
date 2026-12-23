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

export function useUnsavedGuard(
  canSave: boolean,
  template: StickerTemplate,
  saved: StickerTemplate,
) {
  // Compared by content, so undoing back to the saved design asks nothing.
  const confirm = useLeaveGuard(
    canSave && JSON.stringify(template) !== JSON.stringify(saved),
    "Your label changes are not saved. Leave without saving?",
  );
  useEffect(() => setLeaveConfirm(confirm), [confirm]);
}
