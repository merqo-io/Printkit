import { describe, expect, it } from "vitest";
import {
  buildJobReceipt,
  paperWidthFor,
  readReceiptJob,
  receiptJobPayload,
  receiptSourceRef,
} from "./receipt-job";

const order = {
  _printkit_receipt: "v1" as const,
  order_number: "A1",
  items: [{ name: "Chicken rice", qty: 1, price: 4 }],
  total: 4,
};

describe("receipt job payload", () => {
  it("suffixes the source ref with the copy name", () => {
    expect(receiptSourceRef("ord-1", "kitchen")).toBe("ord-1:kitchen");
  });

  it("round-trips the order and variant", () => {
    const stored = receiptJobPayload(order, "customer") as never;
    expect(readReceiptJob(stored)).toEqual({
      payload: order,
      variant: "customer",
    });
  });

  it("rejects labels and unknown variants", () => {
    expect(readReceiptJob({ customer_name: "Ada" })).toBeNull();
    expect(readReceiptJob({ ...order, variant: "other" })).toBeNull();
  });
});

describe("paper width", () => {
  it("uses the receipt printer's roll and 80mm elsewhere", () => {
    expect(paperWidthFor("feie-fp-n80wc")).toBe(80);
    expect(paperWidthFor("virtual")).toBe(80);
    expect(paperWidthFor("no-such-model")).toBe(80);
  });

  it("builds a receipt only for receipt jobs", () => {
    const stored = receiptJobPayload(order, "kitchen") as never;
    expect(buildJobReceipt(stored, "virtual")).toMatchObject({
      variant: "kitchen",
      paperWidthMm: 80,
    });
    expect(buildJobReceipt({ order_number: "7" }, "virtual")).toBeNull();
  });
});
