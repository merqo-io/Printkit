import { describe, it, expect } from "vitest";
import {
  buildReceipt,
  cellCount,
  columnsFor,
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

  it("wraps a long item name into an indented continuation", () => {
    const receipt = buildReceipt(
      {
        ...payload,
        items: [
          { name: "Extra long roasted chicken rice set", qty: 1, price: 9 },
        ],
      },
      { variant: "customer", paperWidthMm: 58 },
    );
    const row = receipt.blocks.find((b) => b.kind === "row");
    expect(row).toMatchObject({ right: "9.00" });
    const continuation = receipt.blocks.find(
      (b) => b.kind === "text" && b.indent === 2,
    );
    expect(continuation).toBeDefined();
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
