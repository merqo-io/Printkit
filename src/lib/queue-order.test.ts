import { describe, it, expect } from "vitest";
import { compareQueueOrder, type QueuedOrder } from "./queue-order";

const at = (fraction: string) => `2026-10-09T00:00:00${fraction}+00:00`;

function sortedIds(rows: QueuedOrder[]): string[] {
  return [...rows].sort(compareQueueOrder).map((r) => r.id);
}

describe("compareQueueOrder", () => {
  it("separates labels created microseconds apart", () => {
    expect(
      sortedIds([
        { id: "a", created_at: at(".123457"), requeued_at: null },
        { id: "b", created_at: at(".123456"), requeued_at: null },
      ]),
    ).toEqual(["b", "a"]);
  });

  it("uses requeued_at first, then created_at", () => {
    expect(
      sortedIds([
        { id: "a", created_at: at(".000002"), requeued_at: at(".5") },
        { id: "b", created_at: at(".000001"), requeued_at: at(".5") },
        { id: "c", created_at: at(".4"), requeued_at: null },
      ]),
    ).toEqual(["c", "b", "a"]);
  });

  it("follows the label number when both times tie", () => {
    const row = (id: string, label: number) => ({
      id,
      created_at: at(""),
      requeued_at: null,
      source_ref: `batch:label:${label}`,
    });
    expect(sortedIds([row("a", 10), row("b", 2)])).toEqual(["b", "a"]);
  });
});
