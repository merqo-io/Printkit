import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import { binarize } from "@/lib/label-raster";
import { mmToPx } from "@/lib/mm";
import {
  printable,
  printFont,
  registerPrintFonts,
  warnUnprintable,
} from "@/lib/print-fonts";
import { ellipsize, wrapText } from "@/lib/text-fit";
import {
  SIZE_MULTIPLIER,
  columnsFor,
  type PaperWidthMm,
  type Receipt,
  type ReceiptAlign,
  type ReceiptBlock,
} from "@/lib/receipt-layout";

export const RECEIPT_DPI = 203;

/** Printable width is narrower than the paper: the head leaves a margin. */
const PRINTABLE_MM: Record<PaperWidthMm, number> = { 58: 48, 80: 72 };

const BASE_LINE_PX = 32;
const BASE_FONT_PX = 24;
const DIVIDER_PX = 16;
const PADDING_PX = 8;
const ROW_GAP_PX = 8;
/** The smallest text that stays readable on thermal paper. */
const MIN_FONT_PX = 20;
/** Indent of a row's continuation lines, in cells. */
const ROW_INDENT = 2;
/** Cells the left side of a row keeps however long the right side is. */
const ROW_MIN_LEFT = 8;
const ASCII = /^[\x00-\x7F]*$/;

/** For text that cannot wrap: shrinks it towards the smallest readable size. */
export function fitFont(
  ctx: SKRSContext2D,
  text: string,
  style: { scale: number; bold: boolean },
  maxWidth: number,
): string {
  const { scale, bold } = style;
  let px = BASE_FONT_PX * scale;
  ctx.font = printFont(px, bold);
  while (px > MIN_FONT_PX && ctx.measureText(text).width > maxWidth) {
    px -= 1;
    ctx.font = printFont(px, bold);
  }
  return ctx.font;
}

export function receiptWidthPx(paperWidthMm: PaperWidthMm): number {
  return mmToPx(PRINTABLE_MM[paperWidthMm], RECEIPT_DPI);
}

export type ReceiptDraw =
  | {
      kind: "text";
      text: string;
      font: string;
      align: ReceiptAlign;
      x: number;
      /** The middle baseline. */
      y: number;
    }
  | { kind: "rule"; y: number };

export type ReceiptRaster = {
  width: number;
  height: number;
  draws: ReceiptDraw[];
  /** Code points of each grapheme printed as "?". */
  replaced: number[][];
};

type Style = { scale: number; bold: boolean };
type Line = { text: string; font: string; align: ReceiptAlign; x: number };

/**
 * Wraps at the full size. Only a grapheme wider than the line makes the font
 * shrink, and a paragraph that still cannot wrap is cut with an ellipsis.
 */
function wrapToFit(
  ctx: SKRSContext2D,
  text: string,
  { scale, bold }: Style,
  maxWidth: number,
): { font: string; lines: string[] } {
  const measure = (value: string) => ctx.measureText(value).width;
  for (let px = BASE_FONT_PX * scale; px >= MIN_FONT_PX; px--) {
    ctx.font = printFont(px, bold);
    const lines = wrapText(text, maxWidth, measure);
    if (lines) return { font: ctx.font, lines };
  }
  ctx.font = printFont(MIN_FONT_PX, bold);
  const lines = text
    .split(/\r?\n/)
    .flatMap(
      (paragraph) =>
        wrapText(paragraph, maxWidth, measure) ?? [
          ellipsize(paragraph, maxWidth, measure),
        ],
    );
  return { font: ctx.font, lines };
}

/**
 * How far the drawn ink reaches above and below the middle baseline. Read from
 * pixels: measureText leaves out how shaping stacks Thai marks.
 */
function inkExtent({ text, font }: Line): { above: number; below: number } {
  const px = Number.parseFloat(font);
  const height = Math.ceil(px * 6);
  const canvas = createCanvas(1, height);
  const probe = canvas.getContext("2d");
  probe.font = font;
  canvas.width = Math.ceil(probe.measureText(text).width + px * 2);
  // Resizing a canvas resets its drawing state.
  probe.font = font;
  probe.textBaseline = "middle";
  const mid = height / 2;
  probe.fillText(text, px, mid);
  const { data } = probe.getImageData(0, 0, canvas.width, height);

  let above = 0;
  let below = 0;
  for (let at = 3; at < data.length; at += 4) {
    if (data[at] <= 127) continue;
    const row = Math.floor(at / 4 / canvas.width);
    above = Math.max(above, mid - row);
    below = Math.max(below, row + 1 - mid);
  }
  return { above, below };
}

function textLines(
  ctx: SKRSContext2D,
  block: Extract<ReceiptBlock, { kind: "text" }>,
  paper: { width: number; cellPx: number },
  replaced: number[][],
): Line[] {
  const scale = SIZE_MULTIPLIER[block.size];
  const indentPx = block.indent * paper.cellPx * scale;
  const { font, lines } = wrapToFit(
    ctx,
    printable(block.text, replaced),
    { scale, bold: block.bold },
    paper.width - indentPx,
  );
  const x = { left: indentPx, center: paper.width / 2, right: paper.width };
  return lines.map((text) => ({
    text,
    font,
    align: block.align,
    x: x[block.align],
  }));
}

/** The right side sits on the first line; the left side wraps beside it. */
function rowLines(
  ctx: SKRSContext2D,
  block: Extract<ReceiptBlock, { kind: "row" }>,
  paper: { width: number; cellPx: number },
  replaced: number[][],
): { lines: Line[]; right: Line } {
  const scale = SIZE_MULTIPLIER[block.size];
  const style = { scale, bold: block.bold };
  const cellPx = paper.cellPx * scale;
  const rightText = printable(block.right, replaced);
  const rightMax = paper.width - ROW_MIN_LEFT * cellPx - ROW_GAP_PX;
  const rightFont = fitFont(ctx, rightText, style, rightMax);
  const measure = (text: string) => ctx.measureText(text).width;
  const right: Line = {
    text:
      measure(rightText) <= rightMax
        ? rightText
        : ellipsize(rightText, rightMax, measure),
    font: rightFont,
    align: "right",
    x: paper.width,
  };

  const indentPx = ROW_INDENT * cellPx;
  const leftMax = Math.min(
    paper.width - ctx.measureText(right.text).width - ROW_GAP_PX,
    paper.width - indentPx,
  );
  const { font, lines } = wrapToFit(
    ctx,
    printable(block.left, replaced),
    style,
    leftMax,
  );
  return {
    right,
    lines: lines.map((text, i) => ({
      text,
      font,
      align: "left",
      x: i === 0 ? 0 : indentPx,
    })),
  };
}

/**
 * Places every line of the receipt. A line is BASE_LINE_PX per size step, and
 * taller only when a script's stacked marks would reach into its neighbours.
 */
export function layoutReceipt(receipt: Receipt): ReceiptRaster {
  registerPrintFonts();

  const width = receiptWidthPx(receipt.paperWidthMm);
  const cellPx = width / columnsFor(receipt.paperWidthMm, "normal");
  const paper = { width, cellPx };
  const ctx = createCanvas(1, 1).getContext("2d");
  const draws: ReceiptDraw[] = [];
  const replaced: number[][] = [];
  let y = PADDING_PX;

  // One pitch for the whole block, so its wrapped lines stay evenly spaced.
  const place = (lines: Line[], scale: number, right?: Line) => {
    let above = (BASE_LINE_PX * scale) / 2;
    let below = above;
    for (const line of right ? [...lines, right] : lines) {
      // Latin ink fits the usual pitch, so only other text is worth probing.
      if (ASCII.test(line.text)) continue;
      const ink = inkExtent(line);
      above = Math.max(above, Math.ceil(ink.above) + 1);
      below = Math.max(below, Math.ceil(ink.below) + 1);
    }
    lines.forEach((line, i) => {
      draws.push({ kind: "text", ...line, y: y + above });
      if (right && i === 0)
        draws.push({ kind: "text", ...right, y: y + above });
      y += above + below;
    });
  };

  for (const block of receipt.blocks) {
    if (block.kind === "divider") {
      draws.push({ kind: "rule", y: y + DIVIDER_PX / 2 });
      y += DIVIDER_PX;
    } else if (block.kind === "feed") {
      y += BASE_LINE_PX * block.lines;
    } else if (block.kind === "text") {
      const lines = textLines(ctx, block, paper, replaced);
      place(lines, SIZE_MULTIPLIER[block.size]);
    } else if (block.kind === "row") {
      const { lines, right } = rowLines(ctx, block, paper, replaced);
      place(lines, SIZE_MULTIPLIER[block.size], right);
    }
  }

  return { width, height: y + PADDING_PX, draws, replaced };
}

/**
 * Draws the receipt to a monochrome PNG as tall as its content. QR blocks
 * are skipped (no QR encoder is bundled); the Feie markup prints them natively.
 */
export async function rasterizeReceipt(receipt: Receipt): Promise<Buffer> {
  const { width, height, draws, replaced } = layoutReceipt(receipt);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "black";
  ctx.textBaseline = "middle";

  for (const draw of draws) {
    if (draw.kind === "rule") {
      ctx.fillRect(0, draw.y - 1, width, 2);
    } else {
      ctx.font = draw.font;
      ctx.textAlign = draw.align;
      ctx.fillText(draw.text, draw.x, draw.y);
    }
  }

  warnUnprintable(replaced);
  binarize(ctx, width, height);
  return canvas.toBuffer("image/png");
}
