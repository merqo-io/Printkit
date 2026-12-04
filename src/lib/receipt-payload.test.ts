import { describe, it, expect } from "vitest";
import { parseReceiptPayload } from "./receipt-payload";

const valid = {
  _printkit_receipt: "v1",
  order_number: "42",
  items: [{ name: "Chicken rice", qty: 2, price: 4 }],
};

describe("parseReceiptPayload", () => {
  it("accepts a minimal payload", () => {
    const result = parseReceiptPayload(valid);
    expect(result.ok).toBe(true);
  });

  it("accepts every optional field", () => {
    const result = parseReceiptPayload({
      ...valid,
      customer_name: "Ada",
      vendor_name: "Ah Seng",
      notes: "No chilli",
      total: 8,
      paid: false,
      created_at: "2026-12-04T10:30:00Z",
    });
    expect(result.ok).toBe(true);
  });

  it("rejects a wrong marker", () => {
    expect(parseReceiptPayload({ ...valid, _printkit_receipt: "v2" }).ok).toBe(
      false,
    );
  });

  it("rejects empty and oversized item lists", () => {
    expect(parseReceiptPayload({ ...valid, items: [] }).ok).toBe(false);
    const many = Array.from({ length: 101 }, () => ({ name: "x", qty: 1 }));
    expect(parseReceiptPayload({ ...valid, items: many }).ok).toBe(false);
  });

  it("rejects a non-integer or zero quantity", () => {
    for (const qty of [0, 1.5]) {
      const result = parseReceiptPayload({
        ...valid,
        items: [{ name: "x", qty }],
      });
      expect(result.ok).toBe(false);
    }
  });

  it("names the failing field", () => {
    const result = parseReceiptPayload({ ...valid, order_number: "" });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toContain("order_number");
  });

  it("rejects a bad timestamp and non-objects", () => {
    expect(parseReceiptPayload({ ...valid, created_at: "yesterday" }).ok).toBe(
      false,
    );
    const result = parseReceiptPayload(null);
    expect(result.ok).toBe(false);
  });
});
