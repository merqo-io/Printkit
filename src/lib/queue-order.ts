export type QueuedOrder = {
  id: string;
  created_at: string;
  requeued_at: string | null;
  source_ref?: string;
};

// Timestamps are compared as text: Date keeps milliseconds only, and the
// labels of one batch differ by microseconds.
function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * The order claim_job hands jobs out in. Without migration 0021 the labels of
 * a batch tie on both times, so the label number at the end of source_ref
 * decides before the id does.
 */
export function compareQueueOrder(a: QueuedOrder, b: QueuedOrder): number {
  return (
    compareText(a.requeued_at ?? a.created_at, b.requeued_at ?? b.created_at) ||
    compareText(a.created_at, b.created_at) ||
    (a.source_ref ?? "").localeCompare(b.source_ref ?? "", "en", {
      numeric: true,
    }) ||
    compareText(a.id, b.id)
  );
}
