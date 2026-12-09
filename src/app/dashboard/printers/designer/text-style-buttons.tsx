import { Bold, Italic, Underline } from "lucide-react";
import { LEGIBLE_FONT_MM } from "./element-edit";

export type TextStyleKey = "bold" | "italic" | "underline";

const styleToggles = [
  ["bold", "Bold", Bold],
  ["italic", "Italic", Italic],
  ["underline", "Underline", Underline],
] as const;

const toggleClass =
  "focus-visible:ring-ring hover:bg-muted border-input aria-pressed:bg-foreground aria-pressed:text-background inline-flex size-9 shrink-0 items-center justify-center rounded-md border focus-visible:ring-2 disabled:opacity-50 pointer-coarse:size-11";

/** Bold, italic and underline toggles; each press reports the key to flip. */
export function TextStyleButtons({
  bold,
  italic,
  underline,
  disabled = false,
  onToggle,
}: {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  disabled?: boolean;
  onToggle: (key: TextStyleKey) => void;
}) {
  const state = { bold, italic, underline };
  return (
    <>
      {styleToggles.map(([key, label, Icon]) => (
        <button
          key={key}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={state[key]}
          disabled={disabled}
          onClick={() => onToggle(key)}
          className={toggleClass}
        >
          <Icon aria-hidden="true" className="size-4" />
        </button>
      ))}
    </>
  );
}

export const SMALL_TEXT_HINT_ID = "small-text-hint";

/**
 * Quiet warning under the size field; 1.5 mm is about 12 dots on a 203 dpi
 * head. The live region stays mounted and only its text changes, so screen
 * readers announce the change.
 */
export function SmallTextHint({ sizeMm }: { sizeMm: number }) {
  return (
    <p
      id={SMALL_TEXT_HINT_ID}
      role="status"
      className="text-muted-foreground text-xs empty:hidden"
    >
      {sizeMm < LEGIBLE_FONT_MM && "Under 1.5 mm may not print clearly."}
    </p>
  );
}
