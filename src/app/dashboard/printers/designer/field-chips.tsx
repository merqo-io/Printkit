import { X } from "lucide-react";
import { Button } from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import { elementName, removeBlockedReason } from "./element-name";

type Element = StickerTemplate["elements"][number];

export function FieldChips({
  elements,
  selectedId,
  onSelect,
  onRemove,
}: {
  elements: Element[];
  selectedId: string;
  onSelect: (id: string) => void;
  onRemove: (element: Element) => void;
}) {
  const canRemove = elements.length > 1;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {elements.map((element) => {
        const name = elementName(element);
        return (
          <div key={element.id} className="inline-flex">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={selectedId === element.id}
              onClick={() => onSelect(element.id)}
              className="aria-pressed:border-foreground rounded-r-none aria-pressed:font-semibold"
            >
              {name}
            </Button>
            <button
              type="button"
              aria-label={`Remove ${name}`}
              title={
                canRemove ? `Remove ${name}` : removeBlockedReason(element.kind)
              }
              aria-describedby={canRemove ? undefined : `${element.id}-blocked`}
              disabled={!canRemove}
              onClick={() => onRemove(element)}
              className="border-input hover:bg-muted focus-visible:ring-ring inline-flex size-8 items-center justify-center rounded-r-md border border-l-0 focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:size-11"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
            {!canRemove && (
              <span id={`${element.id}-blocked`} className="sr-only">
                {removeBlockedReason(element.kind)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
