import { Button } from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";

type Element = StickerTemplate["elements"][number];

const inputClass =
  "border-input bg-background mt-1 w-full rounded-md border px-3 py-2 pointer-coarse:min-h-11";

const geometry = [
  ["xMm", "Left (mm)"],
  ["yMm", "Top (mm)"],
  ["widthMm", "Field width (mm)"],
  ["heightMm", "Field height (mm)"],
] as const;

function FieldOptions({
  element,
  onChange,
}: {
  element: Extract<Element, { kind: "field" }>;
  onChange: (values: Partial<Element>) => void;
}) {
  return (
    <>
      <label className="text-muted-foreground block text-sm font-medium">
        Text size (mm)
        <input
          aria-label="Text size (mm)"
          type="number"
          min="1.5"
          step="0.5"
          value={element.fontSizeMm}
          onChange={(event) =>
            onChange({ fontSizeMm: Number(event.target.value) })
          }
          className={inputClass}
        />
      </label>
      <div className="space-y-3">
        <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
          <input
            type="checkbox"
            checked={element.bold}
            onChange={(event) => onChange({ bold: event.target.checked })}
          />{" "}
          Bold text
        </label>
        <label className="text-muted-foreground block text-sm font-medium">
          Alignment
          <select
            aria-label="Alignment"
            value={element.align}
            onChange={(event) => {
              const alignment = event.target.value;
              if (
                alignment === "left" ||
                alignment === "center" ||
                alignment === "right"
              )
                onChange({ align: alignment });
            }}
            className={inputClass}
          >
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>
    </>
  );
}

export function PositionPanel({
  selected,
  canRemove,
  onChange,
  onRemove,
}: {
  selected: Element;
  canRemove: boolean;
  onChange: (values: Partial<Element>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold">Position and size</h2>
      <div className="grid grid-cols-2 gap-3">
        {geometry.map(([key, label]) => (
          <label
            key={key}
            className="text-muted-foreground text-sm font-medium"
          >
            {label}
            <input
              aria-label={label}
              type="number"
              step="0.5"
              value={selected[key]}
              onChange={(event) =>
                onChange({ [key]: Number(event.target.value) })
              }
              className={inputClass}
            />
          </label>
        ))}
      </div>
      {selected.kind === "field" && (
        <FieldOptions element={selected} onChange={onChange} />
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!canRemove}
        onClick={onRemove}
      >
        {selected.kind === "logo" ? "Remove logo" : "Remove field"}
      </Button>
    </div>
  );
}
