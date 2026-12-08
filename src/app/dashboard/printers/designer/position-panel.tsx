import { useRef, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, Trash2 } from "lucide-react";
import { Button, cn } from "@merqo/ui/primitives";
import {
  CUSTOM_TEXT_MAX_LENGTH,
  type StickerTemplate,
} from "@/lib/sticker-template";
import { NumberField } from "./number-field";
import { deleteBlockedReason, elementName } from "./element-name";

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
    <Section title="Text">
      <label className="text-muted-foreground block text-sm font-medium">
        Text size (mm)
        <NumberField
          label="Text size (mm)"
          min="1.5"
          accepts={(value) => value >= 1.5 && value <= 30}
          value={element.fontSizeMm}
          disabled={disabled}
          onCommit={(value, continuing) =>
            onChange({ fontSizeMm: value }, continuing)
          }
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={element.bold}
          disabled={disabled}
          onClick={() => onChange({ bold: !element.bold })}
          className="aria-pressed:bg-foreground aria-pressed:text-background min-w-11 font-bold pointer-coarse:min-h-11"
        >
          Bold
        </Button>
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
                "focus-visible:ring-ring inline-flex size-9 items-center justify-center focus-visible:z-10 focus-visible:ring-2 pointer-coarse:size-11",
                "hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background disabled:opacity-50",
              )}
            >
              <Icon aria-hidden="true" className="size-4" />
            </button>
          ))}
        </div>
      </div>
    </Section>
  );
}

export function PositionPanel({
  selected,
  canRemove,
  accepts,
  onChange,
  onRemove,
}: {
  selected: Element;
  canRemove: boolean;
  accepts: BoxAccepts;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
  onRemove: () => void;
}) {
  const name = elementName(selected);
  const locked = Boolean(selected.locked);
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
          size="sm"
          aria-label={selected.kind === "logo" ? "Remove logo" : "Remove field"}
          title={
            deleteBlockedReason(selected, canRemove ? 2 : 1) || `Remove ${name}`
          }
          disabled={!canRemove || locked}
          onClick={onRemove}
          className="pointer-coarse:min-h-11"
        >
          <Trash2 aria-hidden="true" className="size-4" />
          Remove
        </Button>
      </div>
      {selected.hidden && (
        <p className="text-muted-foreground text-xs">Hidden, not printed.</p>
      )}
      {locked && (
        <p className="text-muted-foreground text-xs">
          This layer is locked. Unlock it in the Layers list to edit it.
        </p>
      )}
      <Section title="Position">
        <p className="text-muted-foreground text-xs">
          Distance from the top-left corner of the sticker, in mm.
        </p>
        <NumberFields
          rows={position}
          disabled={locked}
          selected={selected}
          accepts={accepts}
          onChange={onChange}
        />
      </Section>
      <Section title="Size">
        <NumberFields
          rows={size}
          disabled={locked}
          selected={selected}
          accepts={accepts}
          onChange={onChange}
        />
      </Section>
      {selected.kind === "text" && (
        <Section title="Content">
          <TextContent
            key={selected.id}
            value={selected.text}
            disabled={locked}
            onChange={onChange}
          />
        </Section>
      )}
      {selected.kind !== "logo" && (
        <TextOptions element={selected} onChange={onChange} disabled={locked} />
      )}
    </div>
  );
}
