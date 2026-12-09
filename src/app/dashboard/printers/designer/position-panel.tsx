import { useId, useRef, useState, type ReactNode } from "react";
import {
  AlignCenter,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalJustifyCenter,
  Bold,
  ChevronDown,
  Italic,
  Underline,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { InfoTooltip } from "@merqo/ui";
import { Button, cn } from "@merqo/ui/primitives";
import {
  CUSTOM_TEXT_MAX_LENGTH,
  type StickerTemplate,
} from "@/lib/sticker-template";
import { NumberField } from "./number-field";
import { deleteBlockedReason, elementName } from "./element-name";
import type { StickerAlignment } from "./element-edit";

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

const stickerAlignments: readonly [StickerAlignment, string, LucideIcon][] = [
  ["left", "Place at left of sticker", AlignStartVertical],
  ["center", "Center horizontally on sticker", AlignHorizontalJustifyCenter],
  ["right", "Place at right of sticker", AlignEndVertical],
  ["top", "Place at top of sticker", AlignStartHorizontal],
  ["middle", "Center vertically on sticker", AlignVerticalJustifyCenter],
  ["bottom", "Place at bottom of sticker", AlignEndHorizontal],
];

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

function Swatches<T extends string>({
  label,
  hint,
  current,
  options,
  disabled,
  onPick,
}: {
  label: string;
  hint: string;
  current: T;
  options: readonly (readonly [T, string, string])[];
  disabled: boolean;
  onPick: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      title={hint}
      className="border-input inline-flex overflow-hidden rounded-md border"
    >
      {options.map(([value, optionLabel, swatch]) => (
        <button
          key={value}
          type="button"
          aria-label={optionLabel}
          title={optionLabel}
          aria-pressed={current === value}
          disabled={disabled}
          onClick={() => onPick(value)}
          className="focus-visible:ring-ring hover:bg-muted aria-pressed:bg-muted inline-flex size-8 items-center justify-center focus-visible:z-10 focus-visible:ring-2 disabled:opacity-50 aria-pressed:[&>span]:ring-2 aria-pressed:[&>span]:ring-blue-600 pointer-coarse:size-11"
        >
          <span
            aria-hidden="true"
            className={cn("border-input size-4 rounded-sm border", swatch)}
          />
        </button>
      ))}
    </div>
  );
}

const toggleClass =
  "focus-visible:ring-ring hover:bg-muted border-input aria-pressed:bg-foreground aria-pressed:text-background inline-flex size-9 shrink-0 items-center justify-center rounded-md border focus-visible:ring-2 disabled:opacity-50 pointer-coarse:size-11";

const styleToggles = [
  ["bold", "Bold", Bold],
  ["italic", "Italic", Italic],
  ["underline", "Underline", Underline],
] as const;

const round1 = (value: number) => Math.round(value * 10) / 10;

function TextOptions({
  element,
  onChange,
  disabled,
}: {
  element: FieldElement;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
  disabled: boolean;
}) {
  return (
    <section aria-label="Text" className="space-y-2">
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
            min="1.5"
            step="0.1"
            decimals={1}
            suffix="mm"
            accepts={(value) => value >= 1.5 && value <= 30}
            value={element.fontSizeMm}
            disabled={disabled}
            onCommit={(value, continuing) =>
              onChange({ fontSizeMm: round1(value) }, continuing)
            }
          />
        </div>
        {styleToggles.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={element[key] === true}
            disabled={disabled}
            onClick={() => onChange({ [key]: element[key] !== true })}
            className={toggleClass}
          >
            <Icon aria-hidden="true" className="size-4" />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Alignment"
          className="border-input inline-flex overflow-hidden rounded-md border"
        >
          {alignments.map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-label={label}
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
        <Swatches
          label="Text colour"
          hint="Black or white only: labels print in 1-bit black and white, so a grey would vanish or print solid."
          current={element.color ?? "black"}
          options={[
            ["black", "Black text", "bg-black"],
            ["white", "White text", "bg-white"],
          ]}
          disabled={disabled}
          onPick={(color) =>
            onChange(color === "white" ? { color, fill: "black" } : { color })
          }
        />
        <Swatches
          label="Fill"
          hint="A black fill puts a solid block behind the text. White text needs it, so choosing white turns it on."
          current={element.fill ?? "none"}
          options={[
            ["none", "No fill", "bg-white"],
            ["black", "Black fill", "bg-black"],
          ]}
          disabled={disabled}
          onPick={(fill) =>
            onChange(
              fill === "none" && element.color === "white"
                ? { fill, color: "black" }
                : { fill },
            )
          }
        />
      </div>
    </section>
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
      <div
        role="group"
        aria-label="Align on sticker buttons"
        className="flex flex-wrap gap-1"
      >
        {stickerAlignments.map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            aria-label={label}
            title={label}
            disabled={disabled}
            onClick={() => onAlign(value)}
            className="border-input focus-visible:ring-ring hover:bg-muted inline-flex size-9 items-center justify-center rounded-md border focus-visible:ring-2 disabled:opacity-50 pointer-coarse:size-11"
          >
            <Icon aria-hidden="true" className="size-4" />
          </button>
        ))}
      </div>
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
