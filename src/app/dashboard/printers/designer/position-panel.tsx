import type { ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, Trash2 } from "lucide-react";
import { Button, cn } from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import { NumberField } from "./number-field";
import { elementName, removeBlockedReason } from "./element-name";

type Element = StickerTemplate["elements"][number];
type FieldElement = Extract<Element, { kind: "field" }>;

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
}: {
  rows: readonly (readonly [
    "xMm" | "yMm" | "widthMm" | "heightMm",
    string,
    string,
  ])[];
  selected: Element;
  accepts: BoxAccepts;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {rows.map(([key, label, aria]) => (
        <label key={key} className="text-muted-foreground text-sm font-medium">
          {label}
          <NumberField
            label={aria}
            value={selected[key]}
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

function TextOptions({
  element,
  onChange,
}: {
  element: FieldElement;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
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
              onClick={() => onChange({ align: value })}
              className={cn(
                "focus-visible:ring-ring inline-flex size-9 items-center justify-center focus-visible:z-10 focus-visible:ring-2 pointer-coarse:size-11",
                "hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background",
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
  return (
    <div
      aria-label={`Editing ${name}`}
      role="group"
      className="border-foreground/20 space-y-4 rounded-lg border p-4"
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
            canRemove ? `Remove ${name}` : removeBlockedReason(selected.kind)
          }
          disabled={!canRemove}
          onClick={onRemove}
          className="pointer-coarse:min-h-11"
        >
          <Trash2 aria-hidden="true" className="size-4" />
          Remove
        </Button>
      </div>
      <Section title="Position">
        <p className="text-muted-foreground text-xs">
          Distance from the top-left corner of the sticker, in mm.
        </p>
        <NumberFields
          rows={position}
          selected={selected}
          accepts={accepts}
          onChange={onChange}
        />
      </Section>
      <Section title="Size">
        <NumberFields
          rows={size}
          selected={selected}
          accepts={accepts}
          onChange={onChange}
        />
      </Section>
      {selected.kind === "field" && (
        <TextOptions element={selected} onChange={onChange} />
      )}
    </div>
  );
}
