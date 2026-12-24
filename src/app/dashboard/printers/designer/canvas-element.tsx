import type { KeyboardEvent, PointerEvent } from "react";
import type { ResizeHandle } from "./sticker-move";
import { ResizeFrame } from "./resize-frame";
import type { StickerTemplate } from "@/lib/sticker-template";
import { elementName } from "./element-name";
import { ElementFace } from "./logo-panel";
import { ElementToolbar } from "./element-toolbar";
import type { DesignerPrinter } from "./designer-printer";
import { mmToPx } from "@/lib/mm";
import { needsBoldFace } from "@/lib/print-legibility";
import { textLook } from "./text-look";
import { InlineTextEdit, startsEdit } from "./inline-text-edit";

type Element = StickerTemplate["elements"][number];

// Mirrors the renderer's small-text rule, using the contain-scale the printer
// will apply; fit-mode shrinking at print time is not predictable here.
function boldFace(
  field: Extract<Element, { kind: "field" | "text" }>,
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

function faceStyle(
  field: Extract<Element, { kind: "field" | "text" }> | null,
  template: StickerTemplate,
  printer: DesignerPrinter | undefined,
  printPreview: boolean,
) {
  if (!field)
    return { fontSize: "12px", fontWeight: 400, textAlign: "center" } as const;
  return {
    fontSize: `${(100 * field.fontSizeMm) / template.widthMm}cqw`,
    fontWeight: boldFace(field, template, printer) ? 700 : 400,
    textAlign: field.align,
    ...textLook(field, printPreview),
  } as const;
}

export function CanvasElement({
  template,
  element,
  pressed,
  logoUrls,
  printer,
  printPreview,
  editing,
  onEditStart,
  onEditEnd,
  onTextDraft,
  onKeyDown,
  onPointerDown,
  onPointerMove,
  onPointerEnd,
  onSelect,
  onResizeStart,
  onResizeMove,
  onResizeEnd,
  canRemove,
  onChange,
  onRemove,
}: {
  template: StickerTemplate;
  element: Element;
  pressed: boolean;
  logoUrls: Record<string, string>;
  printer?: DesignerPrinter;
  printPreview: boolean;
  editing: boolean;
  onEditStart: () => void;
  onEditEnd: (refocus: boolean) => void;
  onTextDraft: (unsaved: boolean) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerEnd: () => void;
  onSelect: () => void;
  onResizeStart: (
    event: PointerEvent<HTMLElement>,
    handle: ResizeHandle,
  ) => void;
  onResizeMove: (event: PointerEvent<HTMLElement>) => void;
  onResizeEnd: () => void;
  canRemove: boolean;
  onChange: (values: Partial<Element>) => void;
  onRemove: () => void;
}) {
  const field = element.kind === "logo" ? null : element;
  const editable = element.kind === "text" && !element.locked;
  const box = {
    left: `${(100 * element.xMm) / template.widthMm}%`,
    top: `${(100 * element.yMm) / template.heightMm}%`,
  };
  const size = {
    width: `${(100 * element.widthMm) / template.widthMm}%`,
    height: `${(100 * element.heightMm) / template.heightMm}%`,
  };
  return (
    <>
      <button
        type="button"
        data-element-id={element.id}
        aria-label={`Select ${field ? elementName(field) : "logo"}`}
        aria-describedby="designer-move-hint"
        aria-pressed={pressed}
        onKeyDown={(event) => {
          if (editable && startsEdit(event)) {
            event.preventDefault();
            onEditStart();
          } else onKeyDown(event);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onClick={onSelect}
        onDoubleClick={editable ? onEditStart : undefined}
        className={`absolute ${element.locked ? "cursor-default" : "cursor-move"} touch-none overflow-hidden whitespace-pre-line leading-tight outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:outline-2 aria-pressed:outline-primary hover:outline-1 hover:outline-dashed hover:outline-primary/50 aria-pressed:hover:outline-solid aria-pressed:hover:outline-primary`}
        style={{
          ...box,
          ...size,
          ...faceStyle(field, template, printer, printPreview),
        }}
      >
        {!editing && (
          <ElementFace
            element={element}
            logoUrls={logoUrls}
            asPrinted={printPreview}
          />
        )}
      </button>
      {editing && element.kind === "text" && (
        <InlineTextEdit
          value={element.text}
          style={{
            ...box,
            ...size,
            ...faceStyle(element, template, printer, printPreview),
          }}
          onCommit={(text) => onChange({ text })}
          onDraft={onTextDraft}
          onDone={onEditEnd}
        />
      )}
      {pressed && !element.locked && (
        <ResizeFrame
          style={{ ...box, ...size }}
          onResizeStart={onResizeStart}
          onResizeMove={onResizeMove}
          onResizeEnd={onResizeEnd}
        />
      )}
      {pressed && (
        // Outside the button, which clips its content, so the tag can sit above the element.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-10 max-w-full -translate-y-full truncate rounded-t-sm bg-primary px-1.5 py-0.5 text-xs leading-none font-medium whitespace-nowrap text-primary-foreground"
          style={box}
        >
          {elementName(element)}
        </span>
      )}
      {pressed && (
        <ElementToolbar
          element={element}
          canRemove={canRemove}
          onChange={onChange}
          onRemove={onRemove}
        />
      )}
    </>
  );
}
