import type { KeyboardEvent, PointerEvent } from "react";
import type { StickerTemplate } from "@/lib/sticker-template";
import { names } from "./sticker-content";
import { ElementFace } from "./logo-panel";
import type { DesignerPrinter } from "./printer-fit-notice";
import { mmToPx } from "@/lib/mm";
import { needsBoldFace } from "@/lib/print-legibility";

type Element = StickerTemplate["elements"][number];

// Mirrors the renderer's small-text rule, using the contain-scale the printer
// will apply; fit-mode shrinking at print time is not predictable here.
function boldFace(
  field: Extract<Element, { kind: "field" }>,
  template: StickerTemplate,
  printer?: DesignerPrinter,
): boolean {
  const dpi = printer?.dpi ?? 203;
  const scale = printer
    ? Math.min(
        printer.labelWidthMm / template.widthMm,
        printer.labelHeightMm / template.heightMm,
      )
    : 1;
  return needsBoldFace({
    bold: field.bold,
    designPx: mmToPx(field.fontSizeMm, dpi),
    scale,
  });
}

export function CanvasElement({
  template,
  element,
  pressed,
  logoUrls,
  printer,
  onKeyDown,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  onSelect,
}: {
  template: StickerTemplate;
  element: Element;
  pressed: boolean;
  logoUrls: Record<string, string>;
  printer?: DesignerPrinter;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerEnd: () => void;
  onSelect: () => void;
}) {
  const field = element.kind === "field" ? element : null;
  return (
    <button
      type="button"
      aria-label={`Select ${field ? names[field.field] : "logo"}`}
      aria-describedby="designer-move-hint"
      aria-pressed={pressed}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
      onClick={onSelect}
      className="absolute cursor-move touch-none overflow-hidden whitespace-pre-line border border-transparent leading-tight outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:border-current"
      style={{
        left: `${(100 * element.xMm) / template.widthMm}%`,
        top: `${(100 * element.yMm) / template.heightMm}%`,
        width: `${(100 * element.widthMm) / template.widthMm}%`,
        height: `${(100 * element.heightMm) / template.heightMm}%`,
        fontSize: field
          ? `${(100 * field.fontSizeMm) / template.widthMm}cqw`
          : "12px",
        fontWeight: field && boldFace(field, template, printer) ? 700 : 400,
        textAlign: field ? field.align : "center",
      }}
    >
      <ElementFace element={element} logoUrls={logoUrls} />
    </button>
  );
}
