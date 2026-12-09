/* eslint-disable no-restricted-syntax -- these are user-picked print colours, stored as data, not theme colours */
import { useRef } from "react";
import { PaintBucket } from "lucide-react";
import { cn } from "@merqo/ui/primitives";
import { BLACK_HEX } from "@/lib/sticker-color";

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

const swatchBase =
  "border-input focus-visible:ring-ring inline-flex size-7 items-center justify-center rounded-full border focus-visible:ring-2 disabled:opacity-50 aria-pressed:ring-2 aria-pressed:ring-blue-600 aria-pressed:ring-offset-1 pointer-coarse:size-11";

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
 * a paint bucket for the fill behind it, so the two never read alike.
 */
export function ColorButton({
  kind,
  color,
  label,
  expanded,
  controls,
  disabled = false,
  onClick,
}: {
  kind: ColorKind;
  /** #rrggbb, or null for "no fill". */
  color: string | null;
  label: string;
  expanded: boolean;
  controls?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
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
 * Preset swatches plus a native colour input. Printers are 1-bit, so the
 * footer says how a colour will come out; the swatches stay full colour so
 * the choice still reads on screen.
 */
export function ColorPalette({
  id,
  label,
  value,
  allowNone = false,
  disabled = false,
  onChange,
}: {
  id?: string;
  label: string;
  /** #rrggbb, or null for "no fill". */
  value: string | null;
  allowNone?: boolean;
  disabled?: boolean;
  /** `continuing` is true after the first change in one picker drag, so callers can fold them into one Undo step. */
  onChange: (color: string | null, continuing: boolean) => void;
}) {
  const reported = useRef(false);
  const current = value?.toLowerCase() ?? null;
  const isPreset = presets.some(([hex]) => hex === current);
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
        {presets.map(([hex, name]) => (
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
              "ring-2 ring-blue-600 ring-offset-1",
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
        Prints in black and white: dark colours print black, light ones white.
      </p>
    </div>
  );
}
