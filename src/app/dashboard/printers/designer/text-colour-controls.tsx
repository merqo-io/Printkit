import { useId, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import { cn } from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import {
  BLACK_HEX,
  fillInk,
  isDarkColor,
  textInk,
  toHex,
} from "@/lib/sticker-color";
import {
  ColorButton,
  ColorPalette,
  colorResult,
  type ColorKind,
} from "./color-control";

type Element = StickerTemplate["elements"][number];
export type FieldElement = Extract<Element, { kind: "field" | "text" }>;
export type Change = (values: Partial<Element>, continuing?: boolean) => void;

const alignments = [
  ["left", "Align left", AlignLeft],
  ["center", "Align center", AlignCenter],
  ["right", "Align right", AlignRight],
] as const;

/**
 * A light text colour prints white, which is invisible without a dark block
 * behind it, so the two choices are kept consistent: picking light text turns
 * the fill on, and clearing the fill turns light text back to black.
 */
export function colorChange(
  element: FieldElement,
  kind: ColorKind,
  picked: string | null,
): Partial<Element> {
  if (kind === "text") {
    const color = picked ?? BLACK_HEX;
    return isDarkColor(color) || fillInk(element.fill) === "black"
      ? { color }
      : { color, fill: BLACK_HEX };
  }
  if (picked === null || !isDarkColor(picked)) {
    return textInk(element.color) === "white"
      ? { fill: picked ?? "none", color: BLACK_HEX }
      : { fill: picked ?? "none" };
  }
  return { fill: picked };
}

/** Says out loud when a pick also moved the other setting. */
export function colorNote(kind: ColorKind, change: Partial<Element>): string {
  if (kind === "text" && "fill" in change)
    return "Added a black fill so white text shows.";
  if (kind === "fill" && "color" in change)
    return "Text turned black because white text needs a black fill.";
  return "";
}

export function AlignButtons({
  value,
  disabled,
  onChange,
}: {
  value: FieldElement["align"];
  disabled: boolean;
  onChange: Change;
}) {
  return (
    <div
      role="group"
      aria-label="Text alignment"
      className="border-input inline-flex overflow-hidden rounded-md border"
    >
      {alignments.map(([key, label, Icon]) => (
        <button
          key={key}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={value === key}
          disabled={disabled}
          onClick={() => onChange({ align: key })}
          className={cn(
            "focus-visible:ring-ring inline-flex size-8 items-center justify-center focus-visible:z-10 focus-visible:ring-2 pointer-coarse:size-11",
            "hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background disabled:opacity-50",
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
        </button>
      ))}
    </div>
  );
}

/** Text colour and fill buttons with the one palette they share. */
export function ColorControls({
  element,
  onChange,
  disabled,
  initialPalette = null,
  leading,
}: {
  element: FieldElement;
  onChange: Change;
  disabled: boolean;
  initialPalette?: ColorKind | null;
  /** Shares the buttons' row, e.g. the alignment group. */
  leading?: ReactNode;
}) {
  const [palette, setPalette] = useState<ColorKind | null>(initialPalette);
  const paletteId = useId();
  const textColor = toHex(element.color, BLACK_HEX);
  const fillColor =
    element.fill === undefined || element.fill === "none"
      ? null
      : toHex(element.fill, BLACK_HEX);
  const [note, setNote] = useState("");
  const textResult = colorResult("text", textColor, element.fill);
  const fillResult = colorResult("fill", fillColor);
  const toggle = (kind: ColorKind) => {
    setNote("");
    setPalette((open) => (open === kind ? null : kind));
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {leading}
        <ColorButton
          kind="text"
          label="Text colour"
          color={textColor}
          result={textResult}
          expanded={palette === "text"}
          controls={paletteId}
          disabled={disabled}
          onClick={() => toggle("text")}
        />
        <ColorButton
          kind="fill"
          label="Fill colour"
          color={fillColor}
          result={fillResult}
          expanded={palette === "fill"}
          controls={paletteId}
          disabled={disabled}
          onClick={() => toggle("fill")}
        />
      </div>
      {palette && (
        <ColorPalette
          key={palette}
          id={paletteId}
          label={palette === "text" ? "Text colour" : "Fill colour"}
          value={palette === "text" ? textColor : fillColor}
          kind={palette}
          result={palette === "text" ? textResult : fillResult}
          note={note}
          allowNone={palette === "fill"}
          disabled={disabled}
          onChange={(picked, continuing) => {
            const change = colorChange(element, palette, picked);
            setNote(colorNote(palette, change));
            onChange(change, continuing);
          }}
        />
      )}
    </>
  );
}

/** Only the colours, with the text palette already open; the phone's Colour sheet. */
export function TextColorPanel({
  element,
  onChange,
}: {
  element: FieldElement;
  onChange: Change;
}) {
  return (
    <div className="space-y-2">
      <ColorControls
        element={element}
        onChange={onChange}
        disabled={Boolean(element.locked)}
        initialPalette="text"
      />
    </div>
  );
}
