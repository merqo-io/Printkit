/* eslint-disable no-restricted-syntax -- these are user-picked print colours, stored as data, not theme colours */
import { useRef } from "react";
import { PaintBucket } from "lucide-react";
import { cn } from "@merqo/ui/primitives";
import { BLACK_HEX, fillInk, isDarkColor, textInk } from "@/lib/sticker-color";

export type ColorKind = "text" | "fill";

const presets = [
  ["#000000", "Black"],
  ["#555555", "Dark grey"],
  ["#9a9a9a", "Light grey"],
  ["#ffffff", "White"],
  ["#d93025", "Red"],
  ["#f29900", "Orange"],
  ["#fbbc04", "Yellow"],
  ["#188038", "Green"],
  ["#1a73e8", "Blue"],
  ["#9334e6", "Purple"],
] as const;

// Selected uses a foreground ring and keyboard focus an outline, so the two never look alike.
const swatchBase =
  "border-input focus-visible:outline-ring focus-within:outline-ring inline-flex size-7 items-center justify-center rounded-full border focus-visible:outline-2 focus-visible:outline-offset-2 focus-within:outline-2 focus-within:outline-offset-2 disabled:opacity-50 aria-pressed:ring-foreground aria-pressed:ring-offset-background aria-pressed:ring-2 aria-pressed:ring-offset-2 pointer-coarse:size-11";

/**
 * What a colour comes out as on the 1-bit head, lower case so it reads in
 * a sentence ("Text colour #e11d48, prints black") and as a footer line.
 */
export function colorResult(
  kind: ColorKind,
  color: string | null,
  fill?: string,
): string {
  if (kind === "text") {
    if (textInk(color ?? undefined) === "black") return "prints black";
    return fillInk(fill) === "black"
      ? "prints white on a black block"
      : "prints white";
  }
  if (color === null) return "no fill";
  return fillInk(color) === "black"
    ? "prints a black block"
    : "this fill prints nothing";
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An "A" over a colour bar, the shape Docs-style editors use for text colour. */
function TextColorIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 13 8 2l5 11M4.9 9h6.2" />
    </svg>
  );
}

/**
 * Button that shows the current colour as a bar under its icon: "A" for text,
 * a paint bucket for the fill behind it, so the two never read alike. Its name
 * carries the colour and what it prints as, since the bar alone says neither.
 */
export function ColorButton({
  kind,
  color,
  label,
  result,
  expanded,
  controls,
  disabled = false,
  onClick,
}: {
  kind: ColorKind;
  /** #rrggbb, or null for "no fill". */
  color: string | null;
  label: string;
  /** From `colorResult`. */
  result: string;
  expanded: boolean;
  controls?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const name = `${label} ${color ?? "none"}, ${result}`;
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-expanded={expanded}
      aria-controls={controls}
      disabled={disabled}
      onClick={onClick}
      className="focus-visible:ring-ring hover:bg-muted border-input aria-expanded:bg-muted inline-flex h-9 min-w-9 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md border px-1.5 focus-visible:ring-2 disabled:opacity-50 pointer-coarse:h-11 pointer-coarse:min-w-11"
    >
      {kind === "text" ? (
        <TextColorIcon />
      ) : (
        <PaintBucket aria-hidden="true" className="size-4" />
      )}
      <span
        aria-hidden="true"
        data-testid={`${kind}-color-bar`}
        className={cn(
          "border-input h-1 w-5 rounded-full border",
          color === null && "border-dashed",
        )}
        style={color ? { backgroundColor: color } : undefined}
      />
    </button>
  );
}

/**
 * Preset swatches plus a native colour input. The footer states what the
 * current colour prints as and updates while the picker is dragged. Fill
 * presets leave out light colours: they print the same as no fill.
 */
export function ColorPalette({
  id,
  kind = "text",
  label,
  value,
  result,
  note = "",
  allowNone = false,
  disabled = false,
  onChange,
}: {
  id?: string;
  kind?: ColorKind;
  label: string;
  /** #rrggbb, or null for "no fill". */
  value: string | null;
  /** From `colorResult`. */
  result: string;
  /** Set when the pick also changed the other setting, so it is never silent. */
  note?: string;
  allowNone?: boolean;
  disabled?: boolean;
  /** `continuing` is true after the first change in one picker drag, so callers can fold them into one Undo step. */
  onChange: (color: string | null, continuing: boolean) => void;
}) {
  const reported = useRef(false);
  const current = value?.toLowerCase() ?? null;
  const shown = presets.filter(([hex]) => kind === "text" || isDarkColor(hex));
  const isPreset = shown.some(([hex]) => hex === current);
  return (
    <div
      id={id}
      role="group"
      aria-label={label}
      className="bg-muted/40 space-y-2 rounded-lg border p-2"
    >
      <div className="flex flex-wrap gap-1.5">
        {allowNone && (
          <button
            type="button"
            aria-label="No fill"
            title="No fill"
            aria-pressed={current === null}
            disabled={disabled}
            onClick={() => onChange(null, false)}
            className={cn(swatchBase, "bg-background relative overflow-hidden")}
          >
            <span
              aria-hidden="true"
              className="bg-destructive absolute h-px w-9 rotate-45"
            />
          </button>
        )}
        {shown.map(([hex, name]) => (
          <button
            key={hex}
            type="button"
            aria-label={name}
            title={name}
            aria-pressed={current === hex}
            disabled={disabled}
            onClick={() => onChange(hex, false)}
            className={swatchBase}
            style={{ backgroundColor: hex }}
          />
        ))}
        <label
          title="Custom colour"
          className={cn(
            swatchBase,
            "relative cursor-pointer overflow-hidden",
            !isPreset &&
              current !== null &&
              "ring-foreground ring-offset-background ring-2 ring-offset-2",
          )}
          style={{
            background:
              "conic-gradient(#d93025, #fbbc04, #188038, #1a73e8, #9334e6, #d93025)",
          }}
        >
          <input
            type="color"
            aria-label={`Custom ${label.toLowerCase()}`}
            disabled={disabled}
            value={current ?? BLACK_HEX}
            onChange={(event) => {
              onChange(event.target.value, reported.current);
              reported.current = true;
            }}
            onBlur={() => {
              reported.current = false;
            }}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>
      <p className="text-muted-foreground text-xs">
        <span>{sentence(result)}.</span>
        <span role="status">{note && ` ${note}`}</span>
      </p>
    </div>
  );
}
