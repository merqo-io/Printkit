import { describe, expect, it } from "vitest";
import {
  buildJobReceipt,
  paperWidthFor,
  readReceiptJob,
  receiptJobPayload,
  receiptSourceRef,
  ReceiptJobError,
  splitReceiptRef,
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

describe("splitReceiptRef", () => {
  it("recovers the kit's order ref and the copy", () => {
    expect(splitReceiptRef("ord:1:kitchen")).toEqual({
      ref: "ord:1",
      variant: "kitchen",
    });
    expect(splitReceiptRef("ord-1")).toBeNull();
  });
});

describe("receipt jobs that cannot print", () => {
  it("fails a receipt payload that does not parse instead of treating it as a label", () => {
    expect(() =>
      buildJobReceipt(
        { _printkit_receipt: "v1", variant: "customer", items: [] },
        "virtual",
      ),
    ).toThrow(ReceiptJobError);
  });

  it("refuses a label-only printer but not the virtual printer", () => {
    const stored = receiptJobPayload(order, "customer") as never;
    expect(() => buildJobReceipt(stored, "niimbot-b1")).toThrow(
      ReceiptJobError,
    );
    expect(() => buildJobReceipt(stored, "no-such-model")).toThrow(
      ReceiptJobError,
    );
    expect(buildJobReceipt(stored, "virtual")).not.toBeNull();
    expect(buildJobReceipt(stored, "feie-fp-n80wc")).not.toBeNull();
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
