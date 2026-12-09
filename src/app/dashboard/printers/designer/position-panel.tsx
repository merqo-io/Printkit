import { useId, useRef, useState, type ReactNode } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronDown,
  Trash2,
} from "lucide-react";
import { InfoTooltip } from "@merqo/ui";
import { Button, cn } from "@merqo/ui/primitives";
import {
  CUSTOM_TEXT_MAX_LENGTH,
  type StickerTemplate,
} from "@/lib/sticker-template";
import {
  BLACK_HEX,
  fillInk,
  isDarkColor,
  textInk,
  toHex,
} from "@/lib/sticker-color";
import { NumberField } from "./number-field";
import { deleteBlockedReason, elementName } from "./element-name";
import {
  MAX_FONT_MM,
  MIN_FONT_MM,
  type StickerAlignment,
} from "./element-edit";
import { AlignGrid } from "./align-grid";
import {
  ColorButton,
  ColorPalette,
  colorResult,
  type ColorKind,
} from "./color-control";
import {
  SMALL_TEXT_HINT_ID,
  SmallTextHint,
  TextStyleButtons,
} from "./text-style-buttons";

type Element = StickerTemplate["elements"][number];
type FieldElement = Extract<Element, { kind: "field" | "text" }>;

const position = [
  ["xMm", "X", "Left (mm)"],
  ["yMm", "Y", "Top (mm)"],
] as const;

const size = [
  ["widthMm", "Width", "Field width (mm)"],
  ["heightMm", "Height", "Field height (mm)"],
] as const;

const alignments = [
  ["left", "Align left", AlignLeft],
  ["center", "Align center", AlignCenter],
  ["right", "Align right", AlignRight],
] as const;

export type BoxAccepts = (
  key: "xMm" | "yMm" | "widthMm" | "heightMm",
  value: number,
) => boolean;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function NumberFields({
  rows,
  selected,
  accepts,
  onChange,
  disabled,
}: {
  rows: readonly (readonly [
    "xMm" | "yMm" | "widthMm" | "heightMm",
    string,
    string,
  ])[];
  selected: Element;
  accepts: BoxAccepts;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
  disabled: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {rows.map(([key, label, aria]) => (
        <label key={key} className="text-muted-foreground text-sm font-medium">
          {label}
          <NumberField
            label={aria}
            value={selected[key]}
            disabled={disabled}
            suffix="mm"
            describedBy={SMALL_TEXT_HINT_ID}
            accepts={(value) => accepts(key, value)}
            onCommit={(value, continuing) =>
              onChange({ [key]: value }, continuing)
            }
          />
        </label>
      ))}
    </div>
  );
}

/**
 * Keeps the typed text as a draft and only reports it while it is valid, so an
 * empty or over-long entry never reaches the schema; the previous text stays.
 */
function textProblem(text: string): string {
  if (text.trim().length === 0) return "Enter at least 1 character.";
  return /\p{Cc}/u.test(text)
    ? "Line breaks and control characters are not allowed."
    : "";
}

function TextContent({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const reported = useRef(false);
  const text = draft ?? value;
  const problem = textProblem(text);
  return (
    <div>
      <input
        aria-label="Text content"
        type="text"
        value={text}
        maxLength={CUSTOM_TEXT_MAX_LENGTH}
        disabled={disabled}
        aria-invalid={Boolean(problem)}
        aria-describedby="text-content-hint"
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          if (textProblem(next)) return;
          onChange({ text: next }, reported.current);
          reported.current = true;
        }}
        onBlur={() => {
          setDraft(null);
          reported.current = false;
        }}
        className="border-input bg-background w-full rounded-md border px-3 py-2 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11"
      />
      <p
        id="text-content-hint"
        className="text-muted-foreground mt-1 flex justify-between text-xs"
      >
        <span role={problem ? "alert" : undefined}>{problem}</span>
        <span>
          {text.length}/{CUSTOM_TEXT_MAX_LENGTH}
        </span>
      </p>
    </div>
  );
}

const round1 = (value: number) => Math.round(value * 10) / 10;

type Change = (values: Partial<Element>, continuing?: boolean) => void;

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

function TextOptions({
  element,
  onChange,
  disabled,
}: {
  element: FieldElement;
  onChange: Change;
  disabled: boolean;
}) {
  const [palette, setPalette] = useState<ColorKind | null>(null);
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
    <Section title="Text">
      {element.kind === "text" && (
        <TextContent
          key={element.id}
          value={element.text}
          disabled={disabled}
          onChange={onChange}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-24 shrink-0">
          <NumberField
            label="Text size"
            min={String(MIN_FONT_MM)}
            step="0.1"
            decimals={1}
            suffix="mm"
            describedBy={SMALL_TEXT_HINT_ID}
            accepts={(value) => value >= MIN_FONT_MM && value <= MAX_FONT_MM}
            value={element.fontSizeMm}
            disabled={disabled}
            onCommit={(value, continuing) =>
              onChange({ fontSizeMm: round1(value) }, continuing)
            }
          />
        </div>
        <TextStyleButtons
          bold={element.bold}
          italic={element.italic === true}
          underline={element.underline === true}
          disabled={disabled}
          onToggle={(key) => onChange({ [key]: element[key] !== true })}
        />
      </div>
      <SmallTextHint sizeMm={element.fontSizeMm} />
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Text alignment"
          className="border-input inline-flex overflow-hidden rounded-md border"
        >
          {alignments.map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={element.align === value}
              disabled={disabled}
              onClick={() => onChange({ align: value })}
              className={cn(
                "focus-visible:ring-ring inline-flex size-8 items-center justify-center focus-visible:z-10 focus-visible:ring-2 pointer-coarse:size-11",
                "hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background disabled:opacity-50",
              )}
            >
              <Icon aria-hidden="true" className="size-4" />
            </button>
          ))}
        </div>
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
    </Section>
  );
}

function AlignOnSticker({
  disabled,
  onAlign,
}: {
  disabled: boolean;
  onAlign: (alignment: StickerAlignment) => void;
}) {
  return (
    <Section title="Align on sticker">
      <AlignGrid disabled={disabled} onAlign={onAlign} />
    </Section>
  );
}

/**
 * The inputs stay mounted while collapsed (just hidden) so a half-typed number
 * and its Undo folding survive toggling the section.
 */
function PositionAndSize({
  selected,
  locked,
  accepts,
  onChange,
}: {
  selected: Element;
  locked: boolean;
  accepts: BoxAccepts;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <section aria-label="Position and size" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen((value) => !value)}
          className="focus-visible:ring-ring text-muted-foreground flex flex-1 items-center gap-1 rounded text-left text-xs font-semibold tracking-wide uppercase focus-visible:ring-2 pointer-coarse:min-h-11"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 transition-transform", !open && "-rotate-90")}
          />
          Position &amp; size
        </button>
        <InfoTooltip
          trigger="tap"
          ariaLabel="About position and size"
          triggerClassName="size-6 pointer-coarse:size-11 shrink-0"
          iconClassName="size-4"
          content="X and Y are the distance from the top-left corner of the sticker, in mm."
        />
      </div>
      <div id={regionId} hidden={!open} className="space-y-3">
        <NumberFields
          rows={position}
          disabled={locked}
          selected={selected}
          accepts={accepts}
          onChange={onChange}
        />
        <NumberFields
          rows={size}
          disabled={locked}
          selected={selected}
          accepts={accepts}
          onChange={onChange}
        />
      </div>
    </section>
  );
}

export function PositionPanel({
  selected,
  canRemove,
  accepts,
  onChange,
  onRemove,
  onAlign,
}: {
  selected: Element;
  canRemove: boolean;
  accepts: BoxAccepts;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
  onRemove: () => void;
  onAlign: (alignment: StickerAlignment) => void;
}) {
  const name = elementName(selected);
  const locked = Boolean(selected.locked);
  const removeBlocked = deleteBlockedReason(selected, canRemove ? 2 : 1);
  return (
    <div
      aria-label={`Editing ${name}`}
      role="group"
      className="bg-card space-y-4 rounded-xl border p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          Editing: <span className="font-bold">{name}</span>
        </h2>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={selected.kind === "logo" ? "Remove logo" : "Remove field"}
          title={removeBlocked || `Remove ${name}`}
          aria-disabled={removeBlocked ? true : undefined}
          aria-describedby={removeBlocked ? "remove-blocked-reason" : undefined}
          onClick={removeBlocked ? undefined : onRemove}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 pointer-coarse:size-11"
        >
          <Trash2 aria-hidden="true" className="size-4" />
        </Button>
        {removeBlocked && (
          <span id="remove-blocked-reason" className="sr-only">
            {removeBlocked}
          </span>
        )}
      </div>
      {selected.hidden && (
        <p className="text-muted-foreground text-xs">Hidden, not printed.</p>
      )}
      {locked && (
        <p className="text-muted-foreground text-xs">
          This layer is locked. Unlock it in the Layers list to edit it.
        </p>
      )}
      {selected.kind !== "logo" && (
        <TextOptions element={selected} onChange={onChange} disabled={locked} />
      )}
      <PositionAndSize
        selected={selected}
        locked={locked}
        accepts={accepts}
        onChange={onChange}
      />
      <AlignOnSticker disabled={locked} onAlign={onAlign} />
    </div>
  );
}
