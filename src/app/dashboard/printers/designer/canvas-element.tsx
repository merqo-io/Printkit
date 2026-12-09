import type { KeyboardEvent, PointerEvent } from "react";
import type { ResizeHandle } from "./sticker-move";
import type { StickerTemplate } from "@/lib/sticker-template";
import { elementName } from "./element-name";
import { ElementFace } from "./logo-panel";
import { ElementToolbar } from "./element-toolbar";
import type { DesignerPrinter } from "./designer-printer";
import { mmToPx } from "@/lib/mm";
import { needsBoldFace } from "@/lib/print-legibility";
import { fillInk, textInk } from "@/lib/sticker-color";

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

const handles: { id: ResizeHandle; place: string }[] = [
  { id: "nw", place: "left-0 top-0 cursor-nwse-resize" },
  { id: "n", place: "left-1/2 top-0 cursor-ns-resize" },
  { id: "ne", place: "left-full top-0 cursor-nesw-resize" },
  { id: "e", place: "left-full top-1/2 cursor-ew-resize" },
  { id: "se", place: "left-full top-full cursor-nwse-resize" },
  { id: "s", place: "left-1/2 top-full cursor-ns-resize" },
  { id: "sw", place: "left-0 top-full cursor-nesw-resize" },
  { id: "w", place: "left-0 top-1/2 cursor-ew-resize" },
];

function textLook(field: Extract<Element, { kind: "field" | "text" }>) {
  return {
    fontStyle: field.italic ? "italic" : undefined,
    textDecoration: field.underline ? "underline" : undefined,
    color: textInk(field.color) === "white" ? "white" : undefined,
    backgroundColor: fillInk(field.fill) === "black" ? "black" : undefined,
  } as const;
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
  const box = {
    left: `${(100 * element.xMm) / template.widthMm}%`,
    top: `${(100 * element.yMm) / template.heightMm}%`,
  };
  return (
    <>
      <button
        type="button"
        data-element-id={element.id}
        aria-label={`Select ${field ? elementName(field) : "logo"}`}
        aria-describedby="designer-move-hint"
        aria-pressed={pressed}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onClick={onSelect}
        className={`absolute ${element.locked ? "cursor-default" : "cursor-move"} touch-none overflow-hidden whitespace-pre-line leading-tight outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:outline-2 aria-pressed:outline-blue-600 hover:outline-1 hover:outline-dashed hover:outline-blue-400 aria-pressed:hover:outline-solid aria-pressed:hover:outline-blue-600`}
        style={{
          ...box,
          width: `${(100 * element.widthMm) / template.widthMm}%`,
          height: `${(100 * element.heightMm) / template.heightMm}%`,
          fontSize: field
            ? `${(100 * field.fontSizeMm) / template.widthMm}cqw`
            : "12px",
          fontWeight: field && boldFace(field, template, printer) ? 700 : 400,
          textAlign: field ? field.align : "center",
          ...(field ? textLook(field) : {}),
        }}
      >
        <ElementFace element={element} logoUrls={logoUrls} />
      </button>
      {pressed && !element.locked && (
        // Sibling of the button so the handles never take the body's move-drag;
        // the frame ignores the pointer and only the handles receive it.
        <div
          data-resize-frame
          className="pointer-events-none absolute z-10"
          style={{
            ...box,
            width: `${(100 * element.widthMm) / template.widthMm}%`,
            height: `${(100 * element.heightMm) / template.heightMm}%`,
          }}
        >
          {handles.map(({ id, place }) => (
            <span
              key={id}
              data-resize-handle={id}
              aria-hidden="true"
              onPointerDown={(event) => onResizeStart(event, id)}
              onPointerMove={onResizeMove}
              onPointerUp={onResizeEnd}
              onPointerCancel={onResizeEnd}
              onLostPointerCapture={onResizeEnd}
              className={`pointer-events-auto absolute size-2.5 -translate-x-1/2 -translate-y-1/2 touch-none rounded-sm border border-blue-600 bg-white pointer-coarse:size-4 ${place}`}
            />
          ))}
        </div>
      )}
      {pressed && (
        // Outside the button, which clips its content, so the tag can sit above the element.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-10 max-w-full -translate-y-full truncate rounded-t-sm bg-blue-600 px-1.5 py-0.5 text-[11px] leading-none font-medium whitespace-nowrap text-white"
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
