import { describe, it, expect, vi } from "vitest";
import {
  buildReceipt,
  type PaperWidthMm,
  type Receipt,
  type ReceiptBlock,
} from "./receipt-layout";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { printFont, registerPrintFonts } from "./print-fonts";
import {
  fitFont,
  layoutReceipt,
  rasterizeReceipt,
  receiptWidthPx,
  type ReceiptDraw,
} from "./receipt-raster";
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

  const named = (name: string) =>
    rasterizeReceipt(
      buildReceipt(
        { ...payloadWith(1, name), customer_name: name },
        { variant: "customer", paperWidthMm: 58 },
      ),
    );

  it("draws Tamil text", async () => {
    expect((await named("தமிழ்")).equals(await named("?"))).toBe(false);
  });

  it("prints missing characters as ? and warns once per receipt", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const missing = await named("\u{20BB7}");
    expect(warn).toHaveBeenCalledOnce();
    expect(missing.equals(await named("?"))).toBe(true);
    warn.mockRestore();
  });
});

describe("fitFont", () => {
  it("shrinks a full-width line to fit the printable width", () => {
    registerPrintFonts();
    const ctx = createCanvas(10, 10).getContext("2d");
    const width = receiptWidthPx(58);
    const text = "W".repeat(32);
    const fitting = "W".repeat(18);
    expect(fitFont(ctx, fitting, { scale: 1, bold: false }, 384)).not.toContain(
      "24px",
    );
    expect(ctx.measureText(fitting).width).toBeLessThanOrEqual(width);
    expect(fitFont(ctx, text, { scale: 1, bold: false }, width)).toContain(
      "20px",
    );
  });

  it("keeps the base size when the text already fits", () => {
    registerPrintFonts();
    const ctx = createCanvas(10, 10).getContext("2d");
    expect(fitFont(ctx, "Tea", { scale: 1, bold: false }, 384)).toContain(
      "24px",
    );
  });

  it("rasterises a long two-column row at 58mm", async () => {
    const receipt = buildReceipt(
      {
        _printkit_receipt: "v1",
        order_number: "1",
        items: [
          {
            name: "Roasted chicken noodle set with extra egg",
            qty: 12,
            price: 123.45,
          },
        ],
      },
      { variant: "customer", paperWidthMm: 58 },
    );
    const png = await rasterizeReceipt(receipt);
    expect(png.readUInt32BE(16)).toBe(receiptWidthPx(58));
  });
});

type TextDraw = Extract<ReceiptDraw, { kind: "text" }>;

const receiptOf = (...blocks: ReceiptBlock[]): Receipt => ({
  paperWidthMm: 58,
  variant: "customer",
  blocks,
});
const textBlock = (text: string): ReceiptBlock => ({
  kind: "text",
  text,
  align: "left",
  size: "normal",
  bold: false,
  indent: 0,
});
const rowBlock = (left: string, right: string): ReceiptBlock => ({
  kind: "row",
  left,
  right,
  size: "normal",
  bold: false,
});
const textDraws = (receipt: Receipt) =>
  layoutReceipt(receipt).draws.filter((d): d is TextDraw => d.kind === "text");

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const clusters = (text: string) =>
  Array.from(segmenter.segment(text), (s) => s.segment).filter(
    (s) => s !== " ",
  );

/** First and last canvas rows the line inks when drawn by itself. */
function inkRows(draw: TextDraw): { first: number; last: number } {
  const margin = 400;
  const canvas = createCanvas(receiptWidthPx(58), margin * 2);
  const ctx = canvas.getContext("2d");
  ctx.font = draw.font;
  ctx.textAlign = draw.align;
  ctx.textBaseline = "middle";
  ctx.fillText(draw.text, draw.x, margin);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rows: number[] = [];
  for (let at = 3; at < data.length; at += 4) {
    if (data[at] > 127) rows.push(Math.floor(at / 4 / canvas.width));
  }
  const offset = draw.y - margin;
  return { first: rows[0] + offset, last: rows[rows.length - 1] + offset };
}

function measured(draw: TextDraw): number {
  const ctx = createCanvas(1, 1).getContext("2d");
  ctx.font = draw.font;
  return ctx.measureText(draw.text).width;
}

const TAMIL = "\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD".repeat(14);
const THAI = "\u0E17\u0E35\u0E48\u0E19\u0E35\u0E48".repeat(14);
const ARABIC = "\u0645\u064E\u0631\u0652\u062D\u064E\u0628\u064B\u0627 ".repeat(
  10,
);
const EMOJI = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}".repeat(20);

describe("layoutReceipt wrapping", () => {
  it.each([
    ["Tamil", TAMIL],
    ["Thai", THAI],
    ["Arabic", ARABIC],
    ["ZWJ emoji", EMOJI],
  ])("wraps %s at full size without splitting a cluster", (_, name) => {
    const draws = textDraws(receiptOf(textBlock(name)));
    expect(draws.length).toBeGreaterThan(1);
    expect(draws.flatMap((d) => clusters(d.text))).toEqual(clusters(name));
    for (const draw of draws) {
      expect(draw.font).toContain("24px");
      expect(measured(draw)).toBeLessThanOrEqual(receiptWidthPx(58));
    }
  });

  it("grows the canvas with the wrapped lines", () => {
    const short = layoutReceipt(receiptOf(textBlock("Tea"))).height;
    const long = layoutReceipt(receiptOf(textBlock(TAMIL))).height;
    expect(long).toBeGreaterThan(short * 2);
  });

  it.each([
    ["Latin", "Chicken rice (large) gypsy"],
    ["CJK", "\u9E21\u996D".repeat(30)],
  ])("keeps the 32 px pitch for %s text", (_, name) => {
    const draws = textDraws(receiptOf(textBlock(`${name}\n${name}`)));
    draws.slice(1).forEach((draw, i) => expect(draw.y - draws[i].y).toBe(32));
    expect(layoutReceipt(receiptOf(textBlock("Tea"))).height).toBe(48);
  });

  it.each([
    ["Thai", "\u0E1B\u0E35\u0E49\u0E48\u0E4B "],
    ["Arabic", `\u0628${"\u0651".repeat(4)} `],
    ["40-mark", `\u0628${"\u0651".repeat(40)} `],
    ["split 40-mark", `\u0628${"\u0651\u0651\u200B".repeat(20)} `],
  ])("gives %s stacks a taller line that holds their ink", (_, unit) => {
    const lines = textDraws(receiptOf(textBlock(unit.repeat(40))));
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[1].y - lines[0].y).toBeGreaterThan(32);
    for (const line of lines) {
      const ink = inkRows(line);
      expect(ink.first).toBeGreaterThanOrEqual(line.top);
      expect(ink.last).toBeLessThan(line.top + line.height);
    }
  });

  // The last word joins two graphemes into one shape that reaches lower.
  it("holds Tamil ink, joined shapes included, inside its band", () => {
    const name = "\u0BA4\u0BBF\u0BC2\u0B82 \u0BB8\u0BCD\u0BB0\u0BC0 ".repeat(
      20,
    );
    for (const line of textDraws(receiptOf(textBlock(name)))) {
      const ink = inkRows(line);
      expect(ink.first).toBeGreaterThanOrEqual(line.top);
      expect(ink.last).toBeLessThan(line.top + line.height);
    }
  });

  it("keeps the canvas edges clear of stacked marks", async () => {
    const stacked = `\u0628${"\u0651".repeat(40)}`;
    const receipt = receiptOf(textBlock(stacked));
    const { width, height } = layoutReceipt(receipt);
    const image = await loadImage(await rasterizeReceipt(receipt));
    const ctx = createCanvas(width, height).getContext("2d");
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, width, height);
    const inked = (row: number) =>
      Array.from({ length: width }, (_, x) => data[(row * width + x) * 4]).some(
        (value) => value === 0,
      );
    expect(inked(0)).toBe(false);
    expect(inked(height - 1)).toBe(false);
  });

  it("puts the price on the first line and indents the rest", () => {
    const name = "1 x Extra long roasted chicken rice set with egg";
    const draws = textDraws(receiptOf(rowBlock(name, "9.00")));
    const [first, price, ...rest] = draws;
    expect(price).toMatchObject({ text: "9.00", align: "right", y: first.y });
    expect(first.x).toBe(0);
    expect(measured(first) + measured(price)).toBeLessThan(receiptWidthPx(58));
    expect(rest.length).toBeGreaterThan(0);
    for (const line of rest) {
      expect(line.x).toBe(24);
      expect(line.y).toBeGreaterThan(first.y);
      expect(line.x + measured(line)).toBeLessThanOrEqual(receiptWidthPx(58));
    }
  });

  it("shrinks or cuts a price too long to sit beside a name", () => {
    const [left, price] = textDraws(receiptOf(rowBlock("Tea", "9".repeat(60))));
    expect(price.text.endsWith("\u2026")).toBe(true);
    expect(price.font).toContain("20px");
    expect(left.text).toBe("Tea");
  });

  it("shrinks for a single cluster wider than the line, then cuts it", () => {
    registerPrintFonts();
    const ctx = createCanvas(1, 1).getContext("2d");
    ctx.font = printFont(24, false);
    // Leading jamo join into one grapheme of any width.
    const cluster = (length: number) => "\u1100".repeat(length);
    let length = 1;
    while (ctx.measureText(cluster(length)).width <= 384) length++;
    const shrunk = textDraws(receiptOf(textBlock(cluster(length))));
    expect(shrunk).toHaveLength(1);
    expect(shrunk[0].font).not.toContain("24px");
    expect(shrunk[0].text).toBe(cluster(length));

    const cut = textDraws(
      receiptOf(textBlock(`Less sugar ${cluster(length * 3)} NO PEANUTS`)),
    );
    expect(cut.map((d) => d.text).join(" ")).toBe(
      "Less sugar \u2026 NO PEANUTS",
    );
  });

  it("caps runaway marks without losing the text after them", () => {
    const name = `Less sugar \u0BA4${"\u0BBE".repeat(40)} NO PEANUTS`;
    const draws = textDraws(receiptOf(textBlock(name)));
    expect(draws.map((d) => d.text).join(" ")).toBe(
      `Less sugar \u0BA4${"\u0BBE".repeat(4)} NO PEANUTS`,
    );
  });

  it("leaves emoji sequences made of several invisible parts whole", () => {
    const flag =
      "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
    const keycap = "1\uFE0F\u20E3";
    const [draw] = textDraws(receiptOf(textBlock(`${flag} ${keycap}`)));
    expect(draw.text).toBe(`${flag} ${keycap}`);
  });

  it("prints an unprintable cluster as a single ?", () => {
    const { draws, replaced } = layoutReceipt(
      receiptOf(textBlock("a \u{20BB7}\u0301\u{20BB7} b")),
    );
    expect(draws).toMatchObject([{ text: "a ? b" }]);
    expect(replaced.flat()).toContain(0x20bb7);
  });

  it("gives blank text one empty line", () => {
    const draws = textDraws(receiptOf(textBlock(""), textBlock("  ")));
    expect(draws.map((d) => d.text)).toEqual(["", ""]);
  });
});
