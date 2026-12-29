import { describe, it, expect } from "vitest";
import { buildLabelLayout } from "./label-layout";
import type { Json } from "@/lib/types";

const size = { widthMm: 40, heightMm: 60 };
// The height of Feie's font at each size, which the nominal positions follow.
const HEIGHT_MM = { sm: 3, md: 6, lg: 9, xl: 12 };
const MIN_GAP_MM = 0.5;
const base = {
  customer_name: "Aisha",
  order_number: "42",
  _printkit_label_batch: "v1",
  item_name: "Kopi",
  label_index: "1",
  label_total: "2",
};

function textElements(payload: Json) {
  return buildLabelLayout(payload, size).elements.flatMap((e) =>
    e.kind === "text" ? [e] : [],
  );
}

describe("buildLabelLayout queue position", () => {
  it("adds a queue line smaller than the ticket number", () => {
    const elements = textElements({ ...base, queue_position: 4 });
    const ticket = elements.find((e) => e.text === "#42");
    const queue = elements.find((e) => e.text === "Queue #4");
    expect(queue?.size).toBe("sm");
    expect(ticket).toMatchObject({ size: "lg", bold: true });
  });

  it("adds no queue line when absent or invalid", () => {
    for (const queue_position of [0, "3", 2.5, null]) {
      const elements = textElements({ ...base, queue_position });
      expect(elements.some((e) => e.text.startsWith("Queue"))).toBe(false);
    }
    const absent = textElements(base);
    expect(absent.some((e) => e.text.startsWith("Queue"))).toBe(false);
  });

  it("places the queue line above ticket and name on a single label", () => {
    const elements = textElements({
      customer_name: "A",
      order_number: "1",
      queue_position: 12,
    });
    const y = (text: string) => elements.find((e) => e.text === text)?.yMm ?? 0;
    expect(y("Queue #12")).toBeLessThan(y("#1"));
    expect(y("#1")).toBeLessThan(y("A"));
  });

  it.each([
    ["40x60 batch", { widthMm: 40, heightMm: 60 }, base],
    ["50x30 batch", { widthMm: 50, heightMm: 30 }, base],
    [
      "40x60 single",
      { widthMm: 40, heightMm: 60 },
      { customer_name: "A", order_number: "1" },
    ],
    [
      "50x30 single",
      { widthMm: 50, heightMm: 30 },
      { customer_name: "A", order_number: "1" },
    ],
  ])("keeps text lines apart on %s", (_name, dims, rest) => {
    const rows = buildLabelLayout({ ...rest, queue_position: 9 }, dims)
      .elements.flatMap((e) =>
        // The unit position shares the queue's row.
        e.kind === "text" && e.block !== "index"
          ? [{ top: e.yMm, bottom: e.yMm + HEIGHT_MM[e.size] }]
          : [],
      )
      .sort((a, b) => a.top - b.top);
    for (let i = 1; i < rows.length; i++)
      expect(rows[i].top - rows[i - 1].bottom).toBeGreaterThanOrEqual(
        MIN_GAP_MM,
      );
  });

  it.each([
    ["batch", base],
    ["batch without a queue", { ...base, queue_position: 0 }],
    ["single", { customer_name: "A", order_number: "1" }],
  ])("keeps the order number clear on a short %s label", (_name, payload) => {
    for (let heightMm = 20; heightMm <= 30; heightMm += 0.5) {
      const rows = buildLabelLayout(
        { queue_position: 9, ...payload },
        { widthMm: 40, heightMm },
      )
        .elements.flatMap((e) =>
          e.kind === "text" && e.block !== "index"
            ? [{ top: e.yMm, bottom: e.yMm + HEIGHT_MM[e.size] }]
            : [],
        )
        .sort((a, b) => a.top - b.top);
      for (let i = 1; i < rows.length; i++)
        expect(rows[i].top).toBeGreaterThanOrEqual(rows[i - 1].bottom);
      expect(rows.at(-1)!.bottom).toBeLessThanOrEqual(heightMm);
    }
  });
});
