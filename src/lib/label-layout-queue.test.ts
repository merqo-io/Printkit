import { describe, it, expect } from "vitest";
import { buildLabelLayout } from "./label-layout";
import type { Json } from "@/lib/types";

const size = { widthMm: 40, heightMm: 60 };
const FONT_SCALE = { sm: 0.08, md: 0.12, lg: 0.18, xl: 0.3 };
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

  it("places the queue line between ticket and name on a single label", () => {
    const elements = textElements({
      customer_name: "A",
      order_number: "1",
      queue_position: 12,
    });
    const y = (text: string) => elements.find((e) => e.text === text)?.yMm ?? 0;
    expect(y("Queue #12")).toBeGreaterThan(y("#1"));
    expect(y("Queue #12")).toBeLessThan(y("A"));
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
        e.kind === "text"
          ? [{ half: (dims.heightMm * FONT_SCALE[e.size]) / 2, y: e.yMm }]
          : [],
      )
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < rows.length; i++) {
      const gap = rows[i].y - rows[i].half - (rows[i - 1].y + rows[i - 1].half);
      expect(gap).toBeGreaterThanOrEqual(MIN_GAP_MM);
    }
  });
});
