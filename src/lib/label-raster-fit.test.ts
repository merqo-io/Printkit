import { createCanvas, loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import {
  buildB1CalibrationLabel,
  buildLabelLayout,
  type LabelBlock,
} from "./label-layout";
import {
  layoutLabelBlocks,
  mmToPx,
  rasterizeLayout,
  type PlacedBlock,
} from "./label-raster";
import { printFont } from "./print-fonts";
import { MIN_REGULAR_PRINT_PX } from "./print-legibility";

const SIZES = [
  [20, 30],
  [25, 50],
  [30, 20],
  [40, 30],
  [40, 60],
  [50, 30],
  [50, 80],
  [60, 40],
] as const;
const DPIS = [203, 300];

const LONG_OPTIONS = "Less sugar, sugar level 25%, oat milk, extra hot, "
  .repeat(6)
  .slice(0, 240);
const CHINESE = "欧阳娜娜超级无敌好喝的黑糖珍珠鲜奶茶".repeat(3).slice(0, 40);

const batch = (over: Record<string, string | number> = {}) => ({
  _printkit_label_batch: "v1",
  order_number: "001",
  customer_name: "Siti Nurhaliza",
  item_name: "Kopi O Kosong Peng",
  item_options: "Less sugar\nExtra hot",
  label_index: "1",
  label_total: "3",
  queue_position: 4,
  ...over,
});

const PAYLOADS = {
  "long Latin text": batch({
    customer_name: "Muhammad Abdullah bin Abdul Rahman Al-Hakimi",
    item_name: "Iced Signature Brown Sugar Boba Fresh Milk with Cheese Foam",
  }),
  "40 Chinese characters": batch({
    customer_name: CHINESE,
    item_name: CHINESE,
  }),
  Tamil: batch({
    customer_name: "திருமதி லட்சுமி சுப்பிரமணியம்",
    item_name: "இஞ்சி பால் தேநீர் குறைந்த சர்க்கரை",
    item_options: "சூடாக\nகுறைந்த சர்க்கரை",
  }),
  "240 characters of options": batch({ item_options: LONG_OPTIONS }),
  "a short order": batch({ customer_name: "Al", item_name: "Teh" }),
};

const blocksFor = (
  payload: Record<string, string | number>,
  widthMm: number,
  heightMm: number,
  dpi = 203,
) => layoutLabelBlocks(buildLabelLayout(payload, { widthMm, heightMm }), dpi);

const find = (blocks: PlacedBlock[], block: LabelBlock) =>
  blocks.find((placed) => placed.block === block);

const bottom = (placed: PlacedBlock) =>
  placed.topPx + placed.lines.length * placed.lineHeightPx;

function expectSound(
  blocks: PlacedBlock[],
  widthMm: number,
  heightMm: number,
  dpi: number,
) {
  const margin = mmToPx(2, dpi);
  const ctx = createCanvas(1, 1).getContext("2d");
  let previous = margin;
  for (const placed of blocks) {
    expect(placed.topPx).toBeGreaterThanOrEqual(previous);
    previous = bottom(placed);
    expect(placed.fontPx).toBeGreaterThanOrEqual(mmToPx(2.5, dpi));
    if (placed.fontPx < MIN_REGULAR_PRINT_PX) expect(placed.bold).toBe(true);
    ctx.font = printFont(placed.fontPx, placed.bold);
    for (const line of placed.lines) {
      expect(ctx.measureText(line).width).toBeLessThanOrEqual(
        mmToPx(widthMm - 4, dpi),
      );
    }
  }
  expect(previous).toBeLessThanOrEqual(mmToPx(heightMm, dpi) - margin);
}

async function pixels(png: Buffer) {
  const image = await loadImage(png);
  const ctx = createCanvas(image.width, image.height).getContext("2d");
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  const { width, height } = image;
  const inked = (top: number, end: number, left = 0, right = width) => {
    for (let y = Math.max(0, top); y < Math.min(height, end); y++)
      for (let x = left; x < right; x++)
        if (data[(y * width + x) * 4] === 0) return true;
    return false;
  };
  return { width, height, inked };
}

// Which cuts a layout shows, checking each only follows the ones before it.
function expectCutOrder(blocks: PlacedBlock[]): string[] {
  const lines = (block: LabelBlock) => find(blocks, block)?.lines.length ?? 0;
  expect(lines("order")).toBe(1);
  expect(lines("index")).toBe(1);

  const options = lines("options");
  const item = lines("item");
  const name = lines("name");
  const queue = lines("queue");
  if (item === 1) expect(options).toBeLessThanOrEqual(2);
  if (name === 1) expect(item).toBeLessThanOrEqual(1);
  if (queue === 0) expect(name).toBeLessThanOrEqual(1);
  if (options === 0) expect(queue).toBe(0);

  const shown = {
    "options cut": find(blocks, "options")?.lines.at(-1)?.endsWith("…"),
    "item cut": item === 1 && name === 2,
    "name cut": name === 1 && queue === 1,
    "queue dropped": name === 1 && queue === 0 && options > 0,
    "options dropped": options === 0,
  };
  return Object.entries(shown)
    .filter(([, on]) => on)
    .map(([cut]) => cut);
}

describe.each(SIZES)("default label %i x %i mm", (widthMm, heightMm) => {
  it.each(DPIS)("keeps every text inside the label at %i dpi", async (dpi) => {
    for (const [name, payload] of Object.entries(PAYLOADS)) {
      const layout = buildLabelLayout(payload, { widthMm, heightMm });
      const blocks = layoutLabelBlocks(layout, dpi);
      expectSound(blocks, widthMm, heightMm, dpi);

      const order = find(blocks, "order")!;
      const index = find(blocks, "index")!;
      expect(order.lines, name).toEqual(["#001"]);
      expect(index.lines, name).toEqual(["1/3"]);

      const { width, height, inked } = await pixels(
        await rasterizeLayout(layout, dpi),
      );
      const edge = mmToPx(1, dpi);
      expect(inked(0, edge), name).toBe(false);
      expect(inked(height - edge, height), name).toBe(false);
      expect(inked(0, height, 0, edge), name).toBe(false);
      expect(inked(0, height, width - edge, width), name).toBe(false);
      expect(inked(order.topPx, bottom(order)), name).toBe(true);
      expect(inked(index.topPx, bottom(index)), name).toBe(true);
    }
  });
});

describe("layoutLabelBlocks", () => {
  it("stacks the blocks in reading order, centred on the height", () => {
    const blocks = blocksFor(PAYLOADS["a short order"], 40, 60);

    expect(blocks.map((placed) => placed.block)).toEqual([
      "order",
      "queue",
      "name",
      "item",
      "options",
      "index",
    ]);
    const above = blocks[0].topPx;
    const below = mmToPx(60, 203) - bottom(blocks[blocks.length - 1]);
    expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
    expect(find(blocks, "options")!.lines).toEqual(["Less sugar, Extra hot"]);
  });

  it("gives a non-batch order only its number, queue and name", () => {
    const blocks = blocksFor(
      { order_number: "0000", customer_name: "Test", queue_position: 2 },
      50,
      30,
    );

    expect(blocks.map((placed) => placed.lines.join())).toEqual([
      "#0000",
      "Queue #2",
      "Test",
    ]);
  });

  it.each([
    [50, 80],
    [40, 60],
    [60, 40],
  ])("does not cut options that have room on %i x %i", (width, height) => {
    const options = find(
      blocksFor(PAYLOADS["240 characters of options"], width, height),
      "options",
    )!;

    expect(options.lines.join("").replace(/\s/g, "")).toBe(
      LONG_OPTIONS.replace(/\s/g, ""),
    );
  });

  it("keeps 44 characters of options whole on 50 x 30", () => {
    const text = "Less sugar, sugar level 25%, oat milk, hot";
    const options = find(
      blocksFor(batch({ item_options: text }), 50, 30),
      "options",
    )!;

    expect(options.lines.join(" ")).toBe(text);
  });

  it.each([
    ["emoji", "👍🏽"],
    ["flags", "🇸🇬"],
    ["Tamil clusters", "நி"],
    ["surrogate pairs", "😀"],
  ])("never splits %s", (_name, cluster) => {
    const text = cluster.repeat(60);
    const blocks = blocksFor(
      batch({ customer_name: text, item_name: text, item_options: text }),
      30,
      40,
    );

    for (const block of ["name", "item", "options"] as const) {
      const shown = find(blocks, block)!.lines.join("").replace("…", "");
      expect(shown).toBe(cluster.repeat(shown.length / cluster.length));
      expect(shown.length).toBeGreaterThan(0);
    }
  });

  it(
    "gives up the least important text first as the label gets shorter",
    { timeout: 60_000 },
    () => {
      const payload = batch({
        customer_name: CHINESE,
        item_name: CHINESE,
        item_options: LONG_OPTIONS,
      });
      const seen = new Set<string>();

      for (let height = 60; height >= 12; height--) {
        for (const cut of expectCutOrder(blocksFor(payload, 40, height)))
          seen.add(cut);
      }

      expect([...seen].sort()).toEqual([
        "item cut",
        "name cut",
        "options cut",
        "options dropped",
        "queue dropped",
      ]);
    },
  );

  it("shortens an order number only once it is at the smallest size", () => {
    const payload = batch({ order_number: "1234567890".repeat(4) });
    const order = find(blocksFor(payload, 30, 20), "order")!;

    expect(order.lines).toHaveLength(1);
    expect(order.lines[0].endsWith("…")).toBe(true);
    expect(order.fontPx).toBe(mmToPx(2.5, 203));

    const short = find(
      blocksFor(batch({ order_number: "12345678" }), 30, 20),
      "order",
    )!;
    expect(short.lines).toEqual(["#12345678"]);
  });

  it("measures the text that prints, after unprintable characters", () => {
    const name = find(
      blocksFor(batch({ customer_name: "A\u{10FFFD}".repeat(3) }), 50, 30),
      "name",
    )!;

    expect(name.lines).toEqual(["A?A?A?"]);
  });
});

describe("calibration label", () => {
  it.each(DPIS)(
    "is drawn exactly where it places text at %i dpi",
    async (dpi) => {
      const layout = buildB1CalibrationLabel();
      const width = mmToPx(layout.widthMm, dpi);
      const height = mmToPx(layout.heightMm, dpi);
      expect(layoutLabelBlocks(layout, dpi)).toEqual([]);

      const canvas = createCanvas(width, height);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "black";
      ctx.textBaseline = "middle";
      for (const element of layout.elements) {
        if (element.kind !== "text") continue;
        const scale = element.size === "md" ? 0.12 : 0.08;
        ctx.font = printFont(Math.round(height * scale), element.bold);
        ctx.textAlign = element.align;
        ctx.fillText(
          element.text,
          mmToPx(element.xMm, dpi),
          mmToPx(element.yMm, dpi),
        );
      }
      const image = ctx.getImageData(0, 0, width, height);
      for (let i = 0; i < image.data.length; i += 4) {
        const [r, g, b] = [image.data[i], image.data[i + 1], image.data[i + 2]];
        const value = 0.299 * r + 0.587 * g + 0.114 * b < 128 ? 0 : 255;
        image.data.fill(value, i, i + 3);
      }
      ctx.putImageData(image, 0, 0);

      const actual = await rasterizeLayout(layout, dpi);
      expect(actual.equals(canvas.toBuffer("image/png"))).toBe(true);
    },
  );
});
