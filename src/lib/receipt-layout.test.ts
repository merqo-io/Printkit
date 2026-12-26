import { describe, it, expect } from "vitest";
import {
  buildReceipt,
  cellCount,
  columnsFor,
  wrapReceiptToCells,
  wrapText,
  type ReceiptBlock,
} from "./receipt-layout";
import type { ReceiptPayload } from "./receipt-payload";

const payload: ReceiptPayload = {
  _printkit_receipt: "v1",
  order_number: "42",
  customer_name: "Ada",
  vendor_name: "Ah Seng",
  items: [
    { name: "Chicken rice", qty: 2, price: 4, options: "No cucumber" },
    { name: "Soup", qty: 1 },
  ],
  notes: "Less salt",
  total: 6.5,
  paid: true,
  created_at: "2026-12-04T02:30:00Z",
};

function texts(blocks: ReceiptBlock[]): string[] {
  return blocks.flatMap((b) => {
    if (b.kind === "text") return [b.text];
    if (b.kind === "row") return [b.left, b.right];
    return [];
  });
}

describe("wrapText", () => {
  it("breaks at spaces within the width", () => {
    expect(wrapText("one two three four", 9)).toEqual([
      "one two",
      "three",
      "four",
    ]);
  });

  it("hard-breaks a word longer than the width", () => {
    expect(wrapText("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });

  it("counts CJK characters as two cells", () => {
    expect(cellCount("鸡饭ab")).toBe(6);
    expect(wrapText("鸡饭鸡饭鸡", 4)).toEqual(["鸡饭", "鸡饭", "鸡"]);
  });
});

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const clusters = (text: string) =>
  Array.from(segmenter.segment(text), (s) => s.segment).filter(
    (s) => s !== " ",
  );

describe("wrapText with combining scripts and emoji", () => {
  it.each([
    ["Tamil", "\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD".repeat(8)],
    ["Thai", "\u0E17\u0E35\u0E48\u0E19\u0E35\u0E48".repeat(8)],
    [
      "Arabic",
      "\u0645\u064E\u0631\u0652\u062D\u064E\u0628\u064B\u0627".repeat(8),
    ],
    ["ZWJ emoji", "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}".repeat(8)],
  ])("never splits a %s cluster", (_, text) => {
    const lines = wrapText(text, 5);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.flatMap(clusters)).toEqual(clusters(text));
    for (const line of lines) expect(cellCount(line)).toBeLessThanOrEqual(5);
  });

  it("counts marks and joiners as nothing and an emoji as two", () => {
    expect(cellCount("\u0BA4\u0BBF")).toBe(1);
    expect(cellCount("e\u0301")).toBe(1);
    expect(cellCount("\u{1F468}\u200D\u{1F469}\u200D\u{1F467}")).toBe(2);
    expect(cellCount("\u2764\uFE0F")).toBe(2);
    expect(cellCount("1\uFE0F\u20E3")).toBe(2);
    expect(cellCount("\u00A9")).toBe(1);
  });

  it("keeps a blank text as one empty line", () => {
    expect(wrapText("", 8)).toEqual([""]);
    expect(wrapText("   ", 8)).toEqual([""]);
  });
});

describe("wrapReceiptToCells", () => {
  const long = buildReceipt(
    {
      ...payload,
      items: [
        {
          name: "Extra long roasted chicken rice set",
          qty: 1,
          price: 9,
          options: "No cucumber, more chilli, sauce on the side please",
        },
      ],
    },
    { variant: "customer", paperWidthMm: 58 },
  );

  it("keeps buildReceipt blocks unwrapped", () => {
    expect(long.blocks).toContainEqual(
      expect.objectContaining({
        kind: "row",
        left: "1 x Extra long roasted chicken rice set",
      }),
    );
  });

  it("wraps rows beside the price and indents the rest", () => {
    const { blocks } = wrapReceiptToCells(long);
    const at = blocks.findIndex((b) => b.kind === "row");
    expect(blocks.slice(at, at + 4)).toMatchObject([
      { left: "1 x Extra long roasted", right: "9.00" },
      { text: "chicken rice set", indent: 2, align: "left" },
      { text: "No cucumber, more chilli,", indent: 4 },
      { text: "sauce on the side please", indent: 4 },
    ]);
  });
});

describe("columnsFor", () => {
  it("scales columns down with text size", () => {
    expect(columnsFor(58, "normal")).toBe(32);
    expect(columnsFor(80, "normal")).toBe(48);
    expect(columnsFor(58, "large")).toBe(16);
    expect(columnsFor(80, "huge")).toBe(16);
  });
});

describe("buildReceipt customer copy", () => {
  it.each([58, 80] as const)("lays out content at %imm", (paper) => {
    const receipt = buildReceipt(payload, {
      variant: "customer",
      paperWidthMm: paper,
    });
    expect(receipt.paperWidthMm).toBe(paper);
    const lines = texts(receipt.blocks);
    expect(lines).toEqual(
      expect.arrayContaining([
        "Ah Seng",
        "#42",
        "Ada",
        "2026-12-04 10:30",
        "2 x Chicken rice",
        "4.00",
        "No cucumber",
        "1 x Soup",
        "Total",
        "6.50",
        "Paid",
        "Note: Less salt",
        "Thank you",
      ]),
    );
    expect(receipt.blocks.at(-1)).toEqual({ kind: "cut" });
  });

  it("prints Unpaid and omits optional parts when absent", () => {
    const receipt = buildReceipt(
      {
        _printkit_receipt: "v1",
        order_number: "7",
        items: [{ name: "Tea", qty: 1 }],
        paid: false,
      },
      { variant: "customer", paperWidthMm: 58 },
    );
    const lines = texts(receipt.blocks);
    expect(lines).toContain("Unpaid");
    expect(lines).not.toContain("Total");
  });
});

describe("buildReceipt kitchen copy", () => {
  it.each([58, 80] as const)("omits money at %imm", (paper) => {
    const receipt = buildReceipt(payload, {
      variant: "kitchen",
      paperWidthMm: paper,
    });
    const lines = texts(receipt.blocks);
    expect(lines).toEqual(
      expect.arrayContaining([
        "KITCHEN",
        "#42",
        "2 x Chicken rice",
        "No cucumber",
        "NOTE: Less salt",
      ]),
    );
    for (const hidden of ["4.00", "Total", "Paid", "Thank you"]) {
      expect(lines).not.toContain(hidden);
    }
  });

  it("prints items large and the order number huge", () => {
    const receipt = buildReceipt(payload, {
      variant: "kitchen",
      paperWidthMm: 80,
    });
    expect(receipt.blocks).toContainEqual(
      expect.objectContaining({ text: "#42", size: "huge" }),
    );
    expect(receipt.blocks).toContainEqual(
      expect.objectContaining({ text: "2 x Chicken rice", size: "large" }),
    );
  });
});
