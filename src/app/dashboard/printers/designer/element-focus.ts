// After a removal the selection moves to the neighbour, and keyboard focus
// follows it so Delete can be pressed again without re-tabbing to the canvas.
export function neighbourId(
  before: { id: string }[],
  after: { id: string }[],
  removedId: string,
): string {
  const index = before.findIndex((element) => element.id === removedId);
  return after[Math.min(index, after.length - 1)].id;
}

export function focusCanvasElement(id: string) {
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`[data-element-id="${id}"]`)?.focus(),
  );
}
