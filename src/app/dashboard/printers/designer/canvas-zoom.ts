import { useCallback, useEffect, useState, type RefObject } from "react";

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
const STEP = 1.25;
const WHEEL_STEP = 1.1;
// Room kept around the label at Fit so its shadow and handles are not cut off.
export const CANVAS_PADDING_PX = 32;
// Phones spend almost the whole width on the label; the gutter keeps its shadow visible.
export const PHONE_GUTTER_PX = 10;

export const clampZoom = (zoom: number) =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export const zoomStep = (zoom: number, direction: 1 | -1) =>
  clampZoom(direction === 1 ? zoom * STEP : zoom / STEP);

export const wheelZoom = (zoom: number, deltaY: number) =>
  clampZoom(deltaY < 0 ? zoom * WHEEL_STEP : zoom / WHEEL_STEP);

/**
 * Pixel width of the label at Fit: the largest label with this aspect ratio
 * that fits the area in both directions. Zero until the area is measured.
 */
export function fitWidthPx(
  area: { width: number; height: number },
  widthMm: number,
  heightMm: number,
  { padding = CANVAS_PADDING_PX, widthOnly = false } = {},
): number {
  const availW = area.width - padding * 2;
  if (widthOnly) return Math.max(availW, 0);
  const availH = area.height - padding * 2;
  if (availW <= 0 || availH <= 0) return 0;
  return Math.min(availW, (availH * widthMm) / heightMm);
}

/** Tracks the preview area and owns the zoom level, 1 being Fit. */
export function useCanvasZoom(
  areaRef: RefObject<HTMLElement | null>,
  { widthMm, heightMm }: { widthMm: number; heightMm: number },
  phone = false,
) {
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = areaRef.current;
    if (!node) return;
    const measure = () =>
      setArea({ width: node.clientWidth, height: node.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [areaRef]);

  // Ctrl or Cmd with the wheel zooms, as in other editors; a plain wheel
  // still scrolls. The listener is non-passive so the page does not zoom too.
  useEffect(() => {
    const node = areaRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((current) => wheelZoom(current, event.deltaY));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [areaRef]);

  const fit = phone
    ? fitWidthPx(area, widthMm, heightMm, {
        padding: PHONE_GUTTER_PX,
        widthOnly: true,
      })
    : fitWidthPx(area, widthMm, heightMm);
  const zoomIn = useCallback(() => setZoom((z) => zoomStep(z, 1)), []);
  const zoomOut = useCallback(() => setZoom((z) => zoomStep(z, -1)), []);
  const reset = useCallback(() => setZoom(1), []);
  return {
    zoom,
    zoomIn,
    zoomOut,
    reset,
    canvasWidthPx: fit > 0 ? Math.round(fit * zoom) : undefined,
  };
}
