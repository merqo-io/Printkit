export type Rect = { left: number; top: number; right: number; bottom: number };

/**
 * Puts the toolbar above the element, flipping below when the visible area has
 * no room at the top, and slides it sideways so it stays inside that area.
 * All rects share one coordinate space; the result is relative to `origin`.
 */
export function placeToolbar({
  element,
  toolbar,
  visible,
  origin,
  gapAbove = 26,
  gapBelow = 8,
}: {
  element: Rect;
  toolbar: { width: number; height: number };
  visible: Rect;
  origin: { left: number; top: number };
  /** Above leaves room for the element's name tag. */
  gapAbove?: number;
  gapBelow?: number;
}): { left: number; top: number; below: boolean } {
  const above = element.top - gapAbove - toolbar.height;
  const belowTop = element.bottom + gapBelow;
  const fitsAbove = above >= visible.top;
  const fitsBelow = belowTop + toolbar.height <= visible.bottom;
  // With no room on either side, the side with more space keeps the clamp
  // from pushing the toolbar over the element.
  const below = fitsAbove
    ? false
    : fitsBelow || visible.bottom - element.bottom > element.top - visible.top;
  const top = below ? belowTop : above;
  const maxLeft = Math.max(visible.left, visible.right - toolbar.width);
  const left = Math.min(maxLeft, Math.max(visible.left, element.left));
  const maxTop = Math.max(visible.top, visible.bottom - toolbar.height);
  return {
    left: left - origin.left,
    top: Math.min(maxTop, Math.max(visible.top, top)) - origin.top,
    below,
  };
}
