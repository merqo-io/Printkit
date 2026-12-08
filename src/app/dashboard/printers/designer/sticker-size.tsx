import type { StickerTemplate } from "@/lib/sticker-template";

const FIELDS = [
  ["widthMm", "Width", "Width (mm)", "Width across the roll"],
  ["heightMm", "Length", "Length (mm)", "Length along the feed"],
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
    <div
      role="group"
      aria-label="Label size"
      className="flex items-center gap-2"
    >
      {FIELDS.map(([key, short, label, hint], index) => (
        <div key={key} className="flex items-center gap-2">
          {index > 0 && (
            <span aria-hidden="true" className="text-muted-foreground text-sm">
              ×
            </span>
          )}
          <label
            title={hint}
            className="text-muted-foreground flex items-center gap-1.5 text-sm font-medium"
          >
            <span aria-hidden="true" className="max-sm:hidden">
              {short}
            </span>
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
              className="border-input bg-background text-foreground h-9 w-14 rounded-md sm:w-16 border px-2 text-center text-sm tabular-nums pointer-coarse:min-h-11"
            />
            <span aria-hidden="true" className="text-xs font-normal">
              mm
            </span>
          </label>
        </div>
      ))}
    </div>
  );
}
