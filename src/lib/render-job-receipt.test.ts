import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createServiceClient: vi.fn() }));

import { receiptJobPayload } from "./receipt-job";
import { renderJobForPrinter } from "./render-job";

const printer = {
  label_width_mm: 40,
  label_height_mm: 60,
  catalog_id: "virtual",
  location_id: "loc-1",
  vendor_id: "vendor-1",
};

const order = {
  _printkit_receipt: "v1" as const,
  order_number: "A1",
  items: [
    { name: "鸡饭 Chicken rice", qty: 2, options: "No cucumber", price: 7 },
  ],
  total: 14,
  paid: false,
};

describe("renderJobForPrinter receipts", () => {
  it("refuses a receipt job on a label printer", async () => {
    await expect(
      renderJobForPrinter(receiptJobPayload(order, "customer") as never, {
        ...printer,
        catalog_id: "niimbot-b1",
      }),
    ).rejects.toThrow("cannot print receipts");
  });

  it("renders a receipt at the roll width with a height set by content", async () => {
    const customer = await renderJobForPrinter(
      receiptJobPayload(order, "customer") as never,
      printer,
    );
    const small = {
      width: customer.readUInt32BE(16),
      height: customer.readUInt32BE(20),
    };
    expect(small.width).toBe(575);

    const longer = await renderJobForPrinter(
      receiptJobPayload(
        { ...order, items: [...order.items, ...order.items, ...order.items] },
        "kitchen",
      ) as never,
      printer,
    );
    expect(longer.readUInt32BE(20)).toBeGreaterThan(small.height ?? 0);
  });
});
