import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { InfoTooltip } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import {
  outOfRange,
  printerSizeMismatch,
  sizeBounds,
  type DesignerPrinter,
} from "./designer-printer";

const FIELDS = [
  ["widthMm", "Width", "Width (mm)", "Width across the roll"],
  ["heightMm", "Length", "Length (mm)", "Length along the feed"],
] as const;

const parseDraft = (text: string) => (text === "" ? NaN : Number(text));

type Draft = Partial<Record<"widthMm" | "heightMm", string>>;

/** Inline size editor for the toolbar; a smaller size moves fields inside instead of failing. */
export function StickerSize({
  template,
  onChange,
  printer,
  onMatch,
}: {
  template: StickerTemplate;
  onChange: (value: StickerTemplate) => void;
  printer?: DesignerPrinter;
  onMatch?: () => void;
}) {
  const bounds = sizeBounds(printer);
  // Tracks what is typed so an out-of-range value is flagged before the field commits on blur.
  const [draft, setDraft] = useState<Draft>({});
  const mismatch = printerSizeMismatch(
    printer,
    template.widthMm,
    template.heightMm,
  );
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div
        role="group"
        aria-label="Label size"
        className="flex flex-wrap items-start gap-2"
      >
        {FIELDS.map(([key, short, label, hint], index) => {
          const range = bounds[key];
          const typed = draft[key];
          const value = typed === undefined ? template[key] : parseDraft(typed);
          const invalid = outOfRange(value, range);
          const hintId = `designer-size-${key}-hint`;
          return (
            <div key={key} className="flex items-start gap-2">
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className="text-muted-foreground mt-2 text-sm pointer-coarse:mt-3"
                >
                  ×
                </span>
              )}
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-0.5">
                  <label
                    title={hint}
                    className="text-muted-foreground flex items-center gap-1.5 text-sm font-medium"
                  >
                    <span aria-hidden="true" className="max-sm:hidden">
                      {short}
                    </span>
                    <input
                      aria-label={label}
                      aria-describedby={hintId}
                      aria-invalid={invalid || undefined}
                      type="number"
                      min={range.min}
                      max={range.max}
                      key={`${key}-${template[key]}`}
                      defaultValue={template[key]}
                      onChange={(event) => {
                        const next = event.currentTarget.value;
                        setDraft((current) => ({ ...current, [key]: next }));
                      }}
                      onBlur={(event) => {
                        const next = event.currentTarget.value;
                        setDraft((current) => ({
                          ...current,
                          [key]: undefined,
                        }));
                        onChange({
                          ...template,
                          [key]: next === "" ? NaN : Number(next),
                        });
                        event.currentTarget.value = String(template[key]);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur();
                      }}
                      className="border-input bg-background text-foreground aria-invalid:border-destructive h-9 w-14 rounded-md border px-2 text-center text-sm tabular-nums pointer-coarse:min-h-11 sm:w-16"
                    />
                    <span aria-hidden="true" className="text-xs font-normal">
                      mm
                    </span>
                  </label>
                  <InfoTooltip
                    trigger="tap"
                    ariaLabel={`${short} limits`}
                    triggerClassName="size-6 pointer-coarse:size-11 shrink-0"
                    iconClassName="size-4"
                    content={`${short} can be ${range.min}–${range.max} mm.`}
                  />
                </div>
                <p
                  id={hintId}
                  className={invalid ? "text-destructive text-xs" : "sr-only"}
                >
                  {invalid ? "Allowed " : ""}
                  {range.min}–{range.max} mm
                </p>
              </div>
            </div>
          );
        })}
      </div>
      {mismatch && printer && (
        <div
          role="note"
          title={`Your ${printer.model} label is ${printer.labelWidthMm} by ${printer.labelHeightMm} mm, but this sticker is ${template.widthMm} by ${template.heightMm} mm. It will be scaled to fit the label and centered. Match the size for the sharpest print.`}
          className="bg-warning/10 inline-flex w-fit max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
        >
          <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
          <span>
            Printer label is {printer.labelWidthMm}×{printer.labelHeightMm} mm
          </span>
          {onMatch && (
            <>
              <span aria-hidden="true">·</span>
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 text-xs"
                aria-label="Match printer size"
                onClick={onMatch}
              >
                Match
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
