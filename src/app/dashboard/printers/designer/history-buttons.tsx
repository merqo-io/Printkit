import { RotateCcw, Undo2 } from "lucide-react";
import type { StickerTemplate } from "@/lib/sticker-template";

/** Undo keeps the user's selection unless that element is gone from the restored template. */
export function selectionAfterUndo(
  restored: StickerTemplate,
  selectedId: string,
) {
  return restored.elements.some((item) => item.id === selectedId)
    ? selectedId
    : restored.elements[0].id;
}

const iconButton =
  "border-input hover:bg-muted text-foreground inline-flex size-9 items-center justify-center rounded-md border disabled:opacity-40 pointer-coarse:size-11";

export function HistoryButtons({
  canUndo,
  onUndo,
  onReset,
}: {
  canUndo: boolean;
  onUndo: () => void;
  onReset: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Undo"
        title="Undo the last change"
        disabled={!canUndo}
        className={iconButton}
        onClick={onUndo}
      >
        <Undo2 aria-hidden="true" className="size-4" />
      </button>
      <button
        type="button"
        aria-label="Reset preview"
        title="Reset to the starting design"
        className={iconButton}
        onClick={onReset}
      >
        <RotateCcw aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
