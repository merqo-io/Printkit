import { Fragment, useId, type KeyboardEvent } from "react";
import { RotateCcw, Undo2 } from "lucide-react";
import { cn } from "@merqo/ui/primitives";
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

/**
 * Icon-only on a precise pointer, where `title` and the shortcut cover the
 * hint; a touch screen has no hover, so the name is written under the icon.
 */
const iconButton =
  "border-input hover:bg-muted text-foreground inline-flex size-9 items-center justify-center rounded-md border disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:w-auto pointer-coarse:min-w-12 pointer-coarse:flex-col pointer-coarse:gap-0.5 pointer-coarse:px-2";

const labelledButton =
  "border-input hover:bg-muted text-foreground inline-flex h-11 min-w-12 flex-col items-center justify-center gap-0.5 rounded-md border px-2 disabled:opacity-40";

const BUTTONS = [
  {
    key: "undo",
    label: "Undo",
    ariaLabel: "Undo",
    help: "Undo the last change (Ctrl+Z)",
    Icon: Undo2,
  },
  {
    key: "reset",
    label: "Reset",
    ariaLabel: "Reset preview",
    help: "Reset to the starting design",
    Icon: RotateCcw,
  },
] as const;

export function HistoryButtons({
  canUndo,
  onUndo,
  onReset,
  labelled = false,
}: {
  /** Always writes each name under its icon; touch screens are labelled either way. */
  labelled?: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onReset: () => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-1">
      {BUTTONS.map(({ key, label, ariaLabel, help, Icon }) => (
        <Fragment key={key}>
          <button
            type="button"
            aria-label={ariaLabel}
            aria-describedby={`${id}-${key}`}
            title={help}
            aria-keyshortcuts={key === "undo" ? "Control+Z Meta+Z" : undefined}
            disabled={key === "undo" ? !canUndo : undefined}
            className={labelled ? labelledButton : iconButton}
            onClick={key === "undo" ? onUndo : onReset}
          >
            <Icon aria-hidden="true" className="size-4" />
            <span
              className={cn(
                "text-[11px] leading-none",
                !labelled && "hidden pointer-coarse:inline",
              )}
            >
              {label}
            </span>
          </button>
          <span id={`${id}-${key}`} className="sr-only">
            {help}
          </span>
        </Fragment>
      ))}
    </div>
  );
}
