import type { KeyboardEvent, RefObject } from "react";
import type { StickerTemplate } from "@/lib/sticker-template";
import { CanvasElement } from "./canvas-element";
import type { useCanvasZoom } from "./canvas-zoom";
import type { DesignerPrinter } from "./designer-printer";
import { MoveHint } from "./move-hint";
import type { useCanvasDrag } from "./use-canvas-drag";
import { byPhone, deselectOnBareTap } from "./use-phone";
import type { useResizeDrag } from "./use-resize-drag";
import { ZoomControls } from "./zoom-controls";

type Element = StickerTemplate["elements"][number];

/** The scrollable sticker area with its fields and the zoom pill pinned under it. */
export function DesignerCanvas({
  areaRef,
  phone,
  template,
  printer,
  printPreview,
  editingId,
  onEditStart,
  onEditEnd,
  onTextDraft,
  selectedId,
  logoUrls,
  zoom,
  dragging,
  resizing,
  onSelect,
  onNudge,
  onChange,
  onRemove,
}: {
  areaRef: RefObject<HTMLElement | null>;
  phone: boolean;
  template: StickerTemplate;
  printer?: DesignerPrinter;
  printPreview: boolean;
  editingId: string;
  onEditStart: (id: string) => void;
  onEditEnd: (id: string, refocus: boolean) => void;
  onTextDraft: (unsaved: boolean) => void;
  selectedId: string;
  logoUrls: Record<string, string>;
  zoom: ReturnType<typeof useCanvasZoom>;
  dragging: ReturnType<typeof useCanvasDrag>;
  resizing: ReturnType<typeof useResizeDrag>;
  onSelect: (id: string) => void;
  onNudge: (event: KeyboardEvent<HTMLButtonElement>, element: Element) => void;
  onChange: (element: Element, values: Partial<Element>) => void;
  onRemove: (element: Element) => void;
}) {
  return (
    <div className="relative flex min-h-0 min-w-0 flex-col">
      <section
        ref={areaRef}
        data-canvas-area
        aria-label="Sticker preview"
        onClick={deselectOnBareTap(phone, () => onSelect(""))}
        className={`bg-muted/60 flex min-h-0 [scrollbar-gutter:stable] overflow-auto lg:h-auto lg:flex-1 lg:[--canvas-h:calc(max(100dvh-var(--designer-top,14rem),29rem)-11rem-4px)] ${byPhone(
          phone,
          "h-[max(12rem,calc(100dvh-var(--designer-top,11rem)-var(--designer-bar,5rem)-0.5rem))] [--canvas-h:max(9rem,calc(100dvh-var(--designer-top,11rem)-var(--designer-bar,5rem)-2rem-4px))] p-0",
          "h-[28rem] [--canvas-h:calc(24rem-4px)] rounded-xl border p-8",
        )}`}
      >
        <div
          aria-label={`Sticker preview, ${template.widthMm} by ${template.heightMm} millimetres`}
          data-sticker-canvas
          data-zoom={zoom.zoom}
          className="relative m-auto shrink-0 bg-white text-black shadow-lg"
          style={{
            aspectRatio: `${template.widthMm} / ${template.heightMm}`,
            containerType: "inline-size",
            width:
              zoom.canvasWidthPx ??
              `min(100%, calc(var(--canvas-h) * ${template.widthMm} / ${template.heightMm}))`,
          }}
        >
          <MoveHint />
          {template.elements
            .filter((element) => !element.hidden)
            .map((element) => (
              <CanvasElement
                key={element.id}
                template={template}
                printer={printer}
                element={element}
                printPreview={printPreview}
                editing={editingId === element.id}
                onEditStart={() => onEditStart(element.id)}
                onEditEnd={(refocus) => onEditEnd(element.id, refocus)}
                onTextDraft={onTextDraft}
                pressed={selectedId === element.id}
                logoUrls={logoUrls}
                onKeyDown={(event) => onNudge(event, element)}
                onPointerDown={(event) => dragging.start(event, element)}
                onPointerMove={dragging.move}
                onPointerEnd={dragging.end}
                onSelect={() => onSelect(element.id)}
                onResizeStart={(event, handle) =>
                  resizing.start(event, element, handle)
                }
                onResizeMove={resizing.move}
                onResizeEnd={resizing.end}
                canRemove={template.elements.length > 1}
                onChange={(values) => onChange(element, values)}
                onRemove={() => onRemove(element)}
              />
            ))}
        </div>
      </section>
      <ZoomControls
        zoom={zoom.zoom}
        onZoomIn={zoom.zoomIn}
        onZoomOut={zoom.zoomOut}
        onFit={zoom.reset}
      />
    </div>
  );
}
