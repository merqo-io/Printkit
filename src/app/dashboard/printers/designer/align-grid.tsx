import { useId } from "react";
import {
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalJustifyCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalJustifyCenter,
  type LucideIcon,
} from "lucide-react";
import type { StickerAlignment } from "./element-edit";

const rows: readonly {
  label: string;
  buttons: readonly [StickerAlignment, string, LucideIcon][];
}[] = [
  {
    label: "Horizontal",
    buttons: [
      ["left", "Place at left of sticker", AlignStartVertical],
      [
        "center",
        "Center horizontally on sticker",
        AlignHorizontalJustifyCenter,
      ],
      ["right", "Place at right of sticker", AlignEndVertical],
    ],
  },
  {
    label: "Vertical",
    buttons: [
      ["top", "Place at top of sticker", AlignStartHorizontal],
      ["middle", "Center vertically on sticker", AlignVerticalJustifyCenter],
      ["bottom", "Place at bottom of sticker", AlignEndHorizontal],
    ],
  },
];

/** Six sticker-alignment buttons as two labelled rows of three: across, then down. */
export function AlignGrid({
  disabled = false,
  onAlign,
}: {
  disabled?: boolean;
  onAlign: (alignment: StickerAlignment) => void;
}) {
  const prefix = useId();
  return (
    <div role="group" aria-label="Align on sticker" className="space-y-1">
      {rows.map(({ label, buttons }) => (
        <div
          key={label}
          role="group"
          aria-labelledby={`${prefix}-${label}`}
          className="flex items-center gap-2"
        >
          <span
            id={`${prefix}-${label}`}
            className="text-muted-foreground w-16 text-xs"
          >
            {label}
          </span>
          <div className="grid grid-cols-3 gap-1">
            {buttons.map(([value, text, Icon]) => (
              <button
                key={value}
                type="button"
                aria-label={text}
                title={text}
                disabled={disabled}
                onClick={() => onAlign(value)}
                className="border-input focus-visible:ring-ring hover:bg-muted inline-flex size-9 items-center justify-center rounded-md border focus-visible:ring-2 disabled:opacity-50 pointer-coarse:size-11"
              >
                <Icon aria-hidden="true" className="size-4" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
