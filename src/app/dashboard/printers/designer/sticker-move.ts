import type { StickerTemplate } from "@/lib/sticker-template";

type Element = StickerTemplate["elements"][number];

const round1 = (value: number) => Math.round(value * 10) / 10;

export function clampPosition(
  template: StickerTemplate,
  element: Element,
  x: number,
  y: number,
) {
  const limit = (value: number, size: number, extent: number) =>
    round1(
      Math.max(
        template.marginMm,
        Math.min(extent - template.marginMm - size, value),
      ),
    );
  return {
    xMm: limit(x, element.widthMm, template.widthMm),
    yMm: limit(y, element.heightMm, template.heightMm),
  };
}

export const MIN_ELEMENT_MM = 2;

export type ResizeHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export type Box = {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  /** Set for text fields; their height cannot go below one line of this size. */
  fontSizeMm?: number;
};

// The renderer's line height is 1.25 x the font size; the extra 0.2 mm covers
// its pixel rounding so a box at the minimum still passes the save-time fit check.
function minHeightMm(box: Box, room: number): number {
  const line = box.fontSizeMm
    ? Math.ceil((box.fontSizeMm * 1.25 + 0.2) * 10) / 10
    : MIN_ELEMENT_MM;
  return Math.min(Math.max(MIN_ELEMENT_MM, line), room);
}

// Brings a box that starts outside the margins back inside them, so the
// clamp bounds below can never invert.
function insideMargins(template: StickerTemplate, box: Box): Box {
  const m = template.marginMm;
  const widthMm = Math.min(box.widthMm, template.widthMm - 2 * m);
  const heightMm = Math.min(box.heightMm, template.heightMm - 2 * m);
  return {
    ...box,
    widthMm,
    heightMm,
    xMm: Math.max(m, Math.min(template.widthMm - m - widthMm, box.xMm)),
    yMm: Math.max(m, Math.min(template.heightMm - m - heightMm, box.yMm)),
  };
}

const between = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

/**
 * New box after dragging a handle by (dx, dy) mm from the box as it was when
 * the drag began. The opposite edge stays put, the moving edge stops at the
 * printable margin and at the minimum size, so a drag can never be rejected.
 * `keepAspect` applies to corner handles only.
 */
export function resizeBox(
  template: StickerTemplate,
  handle: ResizeHandle,
  from: Box,
  {
    dx,
    dy,
    keepAspect = false,
  }: { dx: number; dy: number; keepAspect?: boolean },
): Box {
  const m = template.marginMm;
  const start = insideMargins(template, from);
  const minH = minHeightMm(start, template.heightMm - 2 * m);
  const right = start.xMm + start.widthMm;
  const bottom = start.yMm + start.heightMm;
  let left = start.xMm;
  let top = start.yMm;
  let newRight = right;
  let newBottom = bottom;
  if (handle.includes("w"))
    left = between(left + dx, m, right - MIN_ELEMENT_MM);
  if (handle.includes("e"))
    newRight = between(right + dx, left + MIN_ELEMENT_MM, template.widthMm - m);
  if (handle.includes("n")) top = between(top + dy, m, bottom - minH);
  if (handle.includes("s"))
    newBottom = between(bottom + dy, top + minH, template.heightMm - m);
  const moved = {
    xMm: left,
    yMm: top,
    widthMm: newRight - left,
    heightMm: newBottom - top,
  };
  const box =
    keepAspect && handle.length === 2
      ? scaledBox(template, handle, start, {
          ...moved,
          widthLeads: Math.abs(dx) >= Math.abs(dy),
        })
      : moved;
  return {
    xMm: round1(box.xMm),
    yMm: round1(box.yMm),
    widthMm: round1(box.widthMm),
    heightMm: round1(box.heightMm),
  };
}

// Corner drag that keeps the start ratio: the axis moved further drives the
// scale, which is then held to the room inside the margins and the minimum.
function scaledBox(
  template: StickerTemplate,
  handle: ResizeHandle,
  start: Box,
  { widthLeads, ...moved }: Box & { widthLeads: boolean },
): Box {
  const m = template.marginMm;
  const west = handle.includes("w");
  const north = handle.includes("n");
  const roomW = west
    ? start.xMm + start.widthMm - m
    : template.widthMm - m - start.xMm;
  const roomH = north
    ? start.yMm + start.heightMm - m
    : template.heightMm - m - start.yMm;
  const wanted = widthLeads
    ? moved.widthMm / start.widthMm
    : moved.heightMm / start.heightMm;
  const scale = Math.max(
    Math.min(wanted, roomW / start.widthMm, roomH / start.heightMm),
    MIN_ELEMENT_MM / Math.min(start.widthMm, start.heightMm),
  );
  const widthMm = start.widthMm * scale;
  const heightMm = start.heightMm * scale;
  return {
    xMm: west ? start.xMm + start.widthMm - widthMm : start.xMm,
    yMm: north ? start.yMm + start.heightMm - heightMm : start.yMm,
    widthMm,
    heightMm,
  };
}

/** Typed X/Y/Width/Height held inside the margins instead of refused. */
export function clampEdit(
  template: StickerTemplate,
  target: Element,
  values: Partial<Element>,
): Partial<Element> {
  const next = { ...values };
  if ("widthMm" in values || "heightMm" in values) {
    Object.assign(
      next,
      clampSize(
        template,
        target,
        values.widthMm ?? target.widthMm,
        values.heightMm ?? target.heightMm,
      ),
    );
  }
  if ("xMm" in values || "yMm" in values) {
    const size = {
      ...target,
      widthMm: next.widthMm ?? target.widthMm,
      heightMm: next.heightMm ?? target.heightMm,
    };
    Object.assign(
      next,
      clampPosition(
        template,
        size,
        values.xMm ?? target.xMm,
        values.yMm ?? target.yMm,
      ),
    );
  }
  return next;
}

/** Typed Width/Height held to the minimum and to the room left inside the margins. */
export function clampSize(
  template: StickerTemplate,
  element: Box,
  width: number,
  height: number,
) {
  const size = (value: number, at: number, extent: number, min: number) =>
    round1(Math.max(min, Math.min(extent - template.marginMm - at, value)));
  return {
    widthMm: size(width, element.xMm, template.widthMm, MIN_ELEMENT_MM),
    heightMm: size(
      height,
      element.yMm,
      template.heightMm,
      minHeightMm(element, template.heightMm - 2 * template.marginMm),
    ),
  };
}

/** Arrow-key offset in mm: 1 per press, 10 with Shift. */
export function arrowDelta(key: string, shift: boolean): [number, number] {
  const step = shift ? 10 : 1;
  const dx = { ArrowLeft: -step, ArrowRight: step }[key] ?? 0;
  const dy = { ArrowUp: -step, ArrowDown: step }[key] ?? 0;
  return [dx, dy];
}

export function withValues(
  template: StickerTemplate,
  id: string,
  values: Partial<Element>,
): StickerTemplate {
  return {
    ...template,
    elements: template.elements.map((element) =>
      element.id === id ? ({ ...element, ...values } as Element) : element,
    ),
  };
}

/** Edit for one arrow press, or null when clamping leaves the element where it is. */
export function arrowChange(
  template: StickerTemplate,
  element: Element,
  [dx, dy]: [number, number],
  resize: boolean,
): Partial<Element> | null {
  if (resize) {
    const box = resizeBox(template, "se", element, { dx, dy });
    return box.widthMm === element.widthMm && box.heightMm === element.heightMm
      ? null
      : box;
  }
  const { xMm, yMm } = clampPosition(
    template,
    element,
    element.xMm + dx,
    element.yMm + dy,
  );
  return xMm === element.xMm && yMm === element.yMm ? null : { xMm, yMm };
}

export type DragState = {
  id: string;
  x: number;
  y: number;
  startX: number;
  startY: number;
  canvasWidth: number;
};

/**
 * First spot inside the printable margins, scanning top to bottom then left to
 * right in 1 mm steps, where a box of this size touches no existing element.
 * Falls back to the top-left margin corner when the sticker has no free room.
 */
export function findFreeSpot(
  template: StickerTemplate,
  widthMm: number,
  heightMm: number,
): { xMm: number; yMm: number } {
  return (
    findOpenSpot(template, widthMm, heightMm) ?? {
      xMm: template.marginMm,
      yMm: template.marginMm,
    }
  );
}

/** Like `findFreeSpot`, but null when no spot is free so callers can try a smaller box. */
export function findOpenSpot(
  template: StickerTemplate,
  widthMm: number,
  heightMm: number,
): { xMm: number; yMm: number } | null {
  const { marginMm: m } = template;
  const maxX = template.widthMm - m - widthMm;
  const maxY = template.heightMm - m - heightMm;
  const hits = (x: number, y: number) =>
    template.elements.some(
      (e) =>
        x < e.xMm + e.widthMm &&
        e.xMm < x + widthMm &&
        y < e.yMm + e.heightMm &&
        e.yMm < y + heightMm,
    );
  for (let y = m; y <= maxY; y++)
    for (let x = m; x <= maxX; x++) if (!hits(x, y)) return { xMm: x, yMm: y };
  return null;
}
