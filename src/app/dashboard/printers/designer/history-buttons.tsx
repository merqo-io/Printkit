import type { KeyboardEvent } from "react";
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

/**
 * Native text undo must win inside fields, and there is no redo stack, so
 * Shift+Ctrl+Z is left alone.
 */
function isUndoShortcut(event: KeyboardEvent<HTMLElement>) {
  if (event.key.toLowerCase() !== "z") return false;
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) {
    return false;
  }
  const target = event.target as HTMLElement;
  return !target.closest("input, textarea, select, [contenteditable]");
}

/** preventDefault only fires when an undo actually happens. */
export function undoOnShortcut(
  event: KeyboardEvent<HTMLElement>,
  canUndo: boolean,
  undo: () => void,
) {
  if (!canUndo || !isUndoShortcut(event)) return;
  event.preventDefault();
  undo();
}

const iconButton =
  "border-input hover:bg-muted text-foreground inline-flex size-9 items-center justify-center rounded-md border disabled:opacity-40 pointer-coarse:size-11";

const labelledButton =
  "border-input hover:bg-muted text-foreground inline-flex h-11 min-w-12 flex-col items-center justify-center gap-0.5 rounded-md border px-2 disabled:opacity-40";

export function HistoryButtons({
  canUndo,
  onUndo,
  onReset,
  labelled = false,
}: {
  /** Writes each name under its icon; touch screens have no tooltips. */
  labelled?: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onReset: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Undo"
        title="Undo the last change (Ctrl+Z)"
        aria-keyshortcuts="Control+Z Meta+Z"
        disabled={!canUndo}
        className={labelled ? labelledButton : iconButton}
        onClick={onUndo}
      >
        <Undo2 aria-hidden="true" className="size-4" />
        {labelled && <span className="text-[11px] leading-none">Undo</span>}
      </button>
      <button
        type="button"
        aria-label="Reset preview"
        title="Reset to the starting design"
        className={labelled ? labelledButton : iconButton}
        onClick={onReset}
      >
        <RotateCcw aria-hidden="true" className="size-4" />
        {labelled && <span className="text-[11px] leading-none">Reset</span>}
      </button>
    </div>
  );
}
