import { useState } from "react";
import { isTextFull, newTextElement } from "./add-field-elements";
import { focusCanvasElement } from "./element-focus";
import type { StickerTemplate } from "@/lib/sticker-template";

/** Which custom text box is being edited in place; empty when none is. */
export function useEditingText() {
  const [editingId, setEditingId] = useState("");
  const [textPending, setTextPending] = useState(false);
  return {
    editingId,
    /** Text typed in the box and not yet part of the design. */
    textPending,
    setTextPending,
    startEdit: setEditingId,
    // Opens the new box for typing at once so a vendor never has to hunt for it.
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
