import { useId, useState, type ReactNode } from "react";
import { ChevronDown, Minus, Plus, Trash2 } from "lucide-react";
import { InfoTooltip } from "@merqo/ui";
import { Button, cn } from "@merqo/ui/primitives";
import { type StickerTemplate } from "@/lib/sticker-template";
import { NumberField } from "./number-field";
import { deleteBlockedReason, elementName } from "./element-name";
import {
  MAX_FONT_MM,
  MIN_FONT_MM,
  stepFontSize,
  type StickerAlignment,
} from "./element-edit";
import { TextContent } from "./text-content";
import type { Change, FieldElement } from "./text-colour-controls";
import { AlignGrid } from "./align-grid";
import { ColorControls, AlignButtons } from "./text-colour-controls";
import {
  SMALL_TEXT_HINT_ID,
  SmallTextHint,
  TextStyleButtons,
} from "./text-style-buttons";

type Element = StickerTemplate["elements"][number];

const position = [
  ["xMm", "X", "Left (mm)"],
  ["yMm", "Y", "Top (mm)"],
] as const;

const size = [
  ["widthMm", "Width", "Field width (mm)"],
  ["heightMm", "Height", "Field height (mm)"],
] as const;

export type BoxAccepts = (
  key: "xMm" | "yMm" | "widthMm" | "heightMm",
  value: number,
) => boolean;

function Section({
  title,
  hideTitle = false,
  children,
}: {
  title: string;
  /** For a panel whose sheet title already names it. */
  hideTitle?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3
        className={cn(
          "text-muted-foreground text-xs font-semibold tracking-wide uppercase",
          hideTitle && "sr-only",
        )}
      >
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

const round1 = (value: number) => Math.round(value * 10) / 10;

const stepButton =
  "border-input hover:bg-muted focus-visible:ring-ring inline-flex size-9 shrink-0 items-center justify-center rounded-md border focus-visible:ring-2 disabled:opacity-50 pointer-coarse:size-11";

function TextOptions({
  element,
  onChange,
  disabled,
  stepper = false,
}: {
  element: FieldElement;
  onChange: Change;
  disabled: boolean;
  /** The phone sheet: size steppers and its own B/I/U row, no heading above the sheet's title. */
  stepper?: boolean;
}) {
  const styleButtons = (
    <TextStyleButtons
      bold={element.bold}
      italic={element.italic === true}
      underline={element.underline === true}
      disabled={disabled}
      onToggle={(key) => onChange({ [key]: element[key] !== true })}
    />
  );
  return (
    <Section title="Text" hideTitle={stepper}>
      {element.kind === "field" && (
        <p className="text-muted-foreground text-xs">
          {element.field === "booth_name"
            ? "Filled from the booth or location."
            : "Filled from each order."}{" "}
          Use Add text for your own words.
        </p>
      )}
      {element.kind === "text" && (
        <TextContent
          key={element.id}
          value={element.text}
          disabled={disabled}
          onChange={onChange}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {stepper && (
          <span aria-hidden="true" className="text-sm font-medium">
            Size
          </span>
        )}
        {stepper && (
          <button
            type="button"
            aria-label="Decrease font size"
            disabled={disabled || element.fontSizeMm <= MIN_FONT_MM}
            onClick={() =>
              onChange({ fontSizeMm: stepFontSize(element.fontSizeMm, -1) })
            }
            className={stepButton}
          >
            <Minus aria-hidden="true" className="size-4" />
          </button>
        )}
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
        {stepper && (
          <button
            type="button"
            aria-label="Increase font size"
            disabled={disabled || element.fontSizeMm >= MAX_FONT_MM}
            onClick={() =>
              onChange({ fontSizeMm: stepFontSize(element.fontSizeMm, 1) })
            }
            className={stepButton}
          >
            <Plus aria-hidden="true" className="size-4" />
          </button>
        )}
        {!stepper && styleButtons}
      </div>
      {stepper && (
        <div className="flex flex-wrap items-center gap-2">{styleButtons}</div>
      )}
      <SmallTextHint sizeMm={element.fontSizeMm} />
      <ColorControls
        element={element}
        onChange={onChange}
        disabled={disabled}
        leading={
          <AlignButtons
            value={element.align}
            disabled={disabled}
            onChange={onChange}
          />
        }
      />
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

/** The phone sheet for a text field's look: size, B/I/U, alignment, colour and fill. */
export function TextStylePanel({
  element,
  onChange,
}: {
  element: FieldElement;
  onChange: Change;
}) {
  return (
    <TextOptions
      element={element}
      onChange={onChange}
      disabled={Boolean(element.locked)}
      stepper
    />
  );
}

/**
 * The phone sheet for where a field sits: snapping to the sticker's edges and
 * centre, then exact numbers. Both live in one sheet so "Position" is one idea.
 */
export function PositionSheetPanel({
  selected,
  accepts,
  onChange,
  onAlign,
}: {
  selected: Element;
  accepts: BoxAccepts;
  onChange: Change;
  onAlign: (alignment: StickerAlignment) => void;
}) {
  const locked = Boolean(selected.locked);
  return (
    <div className="space-y-4">
      {locked && (
        <p className="text-muted-foreground text-xs">
          This layer is locked. Unlock it in the Layers list to edit it.
        </p>
      )}
      <Section title="Snap to sticker">
        <AlignGrid disabled={locked} onAlign={onAlign} />
      </Section>
      <Section title="Exact position and size">
        <p className="text-muted-foreground text-xs">
          X and Y are the distance from the top-left corner of the sticker, in
          mm.
        </p>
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
      </Section>
    </div>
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
