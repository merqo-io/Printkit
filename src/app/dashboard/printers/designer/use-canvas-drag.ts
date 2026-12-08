import { useRef, type PointerEvent } from "react";
import { clampPosition, type DragState } from "./sticker-move";
import type { StickerTemplate } from "@/lib/sticker-template";

type Element = StickerTemplate["elements"][number];

/**
 * Pointer dragging of a field. The mm-per-pixel scale comes from the canvas's
 * rendered width at drag start, so it stays right at any zoom level.
 */
export function useCanvasDrag(
  template: StickerTemplate,
  onSelect: (id: string) => void,
  onMove: (id: string, values: { xMm: number; yMm: number }) => void,
  onBoundary: () => void,
) {
  const drag = useRef<DragState | null>(null);

  function start(event: PointerEvent<HTMLButtonElement>, element: Element) {
    const canvas = event.currentTarget.parentElement;
    if (!canvas) return;
    onSelect(element.id);
    if (element.locked) return;
    onBoundary();
    drag.current = {
      id: element.id,
      x: element.xMm,
      y: element.yMm,
      startX: event.clientX,
      startY: event.clientY,
      canvasWidth: canvas.getBoundingClientRect().width,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function end() {
    drag.current = null;
    onBoundary();
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    const element = template.elements.find((item) => item.id === current?.id);
    if (!current || !element || !current.canvasWidth) return;
    const scale = template.widthMm / current.canvasWidth;
    onMove(
      current.id,
      clampPosition(
        template,
        element,
        current.x + (event.clientX - current.startX) * scale,
        current.y + (event.clientY - current.startY) * scale,
      ),
    );
  }

  return { start, move, end };
}
