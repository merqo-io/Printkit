/**
 * Moves one item to `toIndex` of the array (last = front). Out-of-range
 * targets are clamped; an unknown id or a no-op move returns the same array so
 * callers can skip the Undo entry.
 */
export function moveLayer<T extends { id: string }>(
  items: T[],
  id: string,
  toIndex: number,
): T[] {
  const from = items.findIndex((item) => item.id === id);
  const to = Math.max(0, Math.min(items.length - 1, toIndex));
  if (from === -1 || from === to) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
