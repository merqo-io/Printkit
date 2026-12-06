import type { StickerTemplate } from "@/lib/sticker-template";

const FIELDS = [
  ["widthMm", "W", "Width (mm)", "Width across the roll"],
  ["heightMm", "L", "Length (mm)", "Length along the feed"],
] as const;

/** Inline size editor for the toolbar; a smaller size moves fields inside instead of failing. */
export function StickerSize({
  template,
  onChange,
}: {
  template: StickerTemplate;
  onChange: (value: StickerTemplate) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {FIELDS.map(([key, short, label, hint], index) => (
        <div key={key} className="flex items-center gap-1.5">
          {index > 0 && (
            <span aria-hidden="true" className="text-muted-foreground text-sm">
              ×
            </span>
          )}
          <label
            title={hint}
            className="text-muted-foreground flex items-center gap-1 text-xs font-medium"
          >
            <span aria-hidden="true">{short}</span>
            <input
              aria-label={label}
              type="number"
              min={20}
              key={`${key}-${template[key]}`}
              defaultValue={template[key]}
              onBlur={(event) => {
                const value = event.currentTarget.value;
                onChange({
                  ...template,
                  [key]: value === "" ? NaN : Number(value),
                });
                event.currentTarget.value = String(template[key]);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              className="border-input bg-background text-foreground w-16 rounded-md border px-2 py-1.5 text-sm pointer-coarse:min-h-11"
            />
          </label>
        </div>
      ))}
      <span className="text-muted-foreground text-xs">mm</span>
    </div>
  );
}
