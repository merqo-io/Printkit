import { describe, it, expect } from "vitest";
import { buildReceipt, type PaperWidthMm } from "./receipt-layout";
import { rasterizeReceipt, receiptWidthPx } from "./receipt-raster";
import type { ReceiptPayload } from "./receipt-payload";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function payloadWith(count: number, name = "Chicken rice"): ReceiptPayload {
  return {
    _printkit_receipt: "v1",
    order_number: "42",
    items: Array.from({ length: count }, () => ({ name, qty: 1, price: 3 })),
    total: 3 * count,
  };
}

async function render(count: number, paper: PaperWidthMm = 58) {
  const receipt = buildReceipt(payloadWith(count), {
    variant: "customer",
    paperWidthMm: paper,
  });
  return rasterizeReceipt(receipt);
}

describe("rasterizeReceipt", () => {
  it("returns a PNG at the printable width", async () => {
    const png = await render(2);
    expect(png.subarray(0, 8)).toEqual(PNG_MAGIC);
    expect(png.readUInt32BE(16)).toBe(receiptWidthPx(58));
    expect(receiptWidthPx(58)).toBe(384);
    expect(receiptWidthPx(80)).toBe(575);
  });

  it("uses the wider printable area for 80mm paper", async () => {
    const png = await render(2, 80);
    expect(png.readUInt32BE(16)).toBe(575);
  });

  it("grows taller with more items", async () => {
    const short = (await render(1)).readUInt32BE(20);
    const tall = (await render(10)).readUInt32BE(20);
    expect(tall).toBeGreaterThan(short);
  });

  it("draws CJK text and the kitchen variant", async () => {
    const receipt = buildReceipt(payloadWith(1, "鸡饭"), {
      variant: "kitchen",
      paperWidthMm: 58,
    });
    const png = await rasterizeReceipt(receipt);
    expect(png.subarray(0, 8)).toEqual(PNG_MAGIC);
  });
});
