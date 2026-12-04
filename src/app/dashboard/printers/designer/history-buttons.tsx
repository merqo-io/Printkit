import { Button } from "@merqo/ui/primitives";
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
    <>
      <Button
        type="button"
        variant="outline"
        disabled={!canUndo}
        className="mr-2"
        onClick={onUndo}
      >
        Undo
      </Button>
      <Button type="button" variant="outline" onClick={onReset}>
        Reset preview
      </Button>
    </>
  );
}
