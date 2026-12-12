import { useState } from "react";
import { isTextFull, newTextElement } from "./add-field-elements";
import { focusCanvasElement } from "./element-focus";
import type { StickerTemplate } from "@/lib/sticker-template";

/** Which custom text box is being edited in place; empty when none is. */
export function useEditingText() {
  const [editingId, setEditingId] = useState("");
  return {
    editingId,
    startEdit: setEditingId,
    /** Adds a custom text box through `add` (which selects it) and opens it for typing (Enter or Escape then returns focus to the box). No-op when the sticker is full. */
    addTextBox(
      template: StickerTemplate,
      add: (element: StickerTemplate["elements"][number]) => void,
    ) {
      if (isTextFull(template)) return;
      const added = newTextElement(template);
      add(added);
      setEditingId(added.id);
    },
    endEdit(id: string, refocus: boolean) {
      setEditingId("");
      if (refocus) focusCanvasElement(id);
    },
  };
}
