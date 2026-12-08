import { useRef, type PointerEvent } from "react";
import {
  stickerTemplateSchema,
  type StickerTemplate,
} from "@/lib/sticker-template";
import {
  resizeBox,
  withValues,
  type Box,
  type ResizeHandle,
} from "./sticker-move";

type Element = StickerTemplate["elements"][number];

type ResizeState = {
  id: string;
  handle: ResizeHandle;
  box: Box;
  startX: number;
  startY: number;
  canvasWidth: number;
  base: StickerTemplate;
  pushed: boolean;
};

/**
 * Pointer resize of the selected element. The clamped result is always valid,
 * so a drag is never rejected. `onLive` receives each new template plus the
 * pre-drag one on the first change only, which makes the drag one Undo step.
 */
export function useResizeDrag(
  template: StickerTemplate,
  onLive: (next: StickerTemplate, undoTo: StickerTemplate | null) => void,
) {
  const state = useRef<ResizeState | null>(null);

  function start(
    event: PointerEvent<HTMLElement>,
    element: Element,
    handle: ResizeHandle,
  ) {
    const canvas = event.currentTarget.closest("[data-sticker-canvas]");
    if (!canvas || element.locked) return;
    event.preventDefault();
    state.current = {
      id: element.id,
      handle,
      box: {
        xMm: element.xMm,
        yMm: element.yMm,
        widthMm: element.widthMm,
        heightMm: element.heightMm,
        fontSizeMm: element.kind === "logo" ? undefined : element.fontSizeMm,
      },
      startX: event.clientX,
      startY: event.clientY,
      canvasWidth: canvas.getBoundingClientRect().width,
      base: template,
      pushed: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = state.current;
    const element = template.elements.find((item) => item.id === current?.id);
    if (!current || !element || !current.canvasWidth) return;
    const scale = template.widthMm / current.canvasWidth;
    const box = resizeBox(template, current.handle, current.box, {
      dx: (event.clientX - current.startX) * scale,
      dy: (event.clientY - current.startY) * scale,
      keepAspect: element.kind === "logo",
    });
    const unchanged =
      box.xMm === element.xMm &&
      box.yMm === element.yMm &&
      box.widthMm === element.widthMm &&
      box.heightMm === element.heightMm;
    if (unchanged) return;
    const result = stickerTemplateSchema.safeParse(
      withValues(template, element.id, box),
    );
    if (!result.success) return;
    onLive(result.data, current.pushed ? null : current.base);
    current.pushed = true;
  }

  function end() {
    state.current = null;
  }

  return { start, move, end };
}
