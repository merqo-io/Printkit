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
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** Real scripts stack no more marks than this; more outgrows any line. */
const MAX_MARKS = 4;
// Invisible characters between marks do not stop them stacking, so are skipped
// over. Excluding marks from them keeps the match from backtracking.
const UNSEEN = String.raw`(?:(?!\p{Mark})[\p{Grapheme_Extend}\p{Default_Ignorable_Code_Point}])*`;
const EXCESS_MARKS = new RegExp(
  String.raw`((?:\p{Mark}${UNSEEN}){${MAX_MARKS - 1}}\p{Mark})(?:${UNSEEN}\p{Mark})+`,
  "gu",
);
/** Single characters that sit inside the em box, so never need a taller line. */
const EM_BOX =
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u;
// Letters here change shape with their neighbours, across grapheme boundaries,
// so these words are probed whole.
const JOINING = /[\p{Script=Arabic}\p{Script=Tamil}]/u;
const PROBE_HEIGHT_EM = 8;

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
      /** The band the line owns; no ink of a neighbour enters it. */
      top: number;
      height: number;
    }
  | { kind: "rule"; y: number };

export type ReceiptRaster = {
  width: number;
  height: number;
  draws: ReceiptDraw[];
  /** Code points of each grapheme printed as "?". */
  replaced: number[][];
};

const clean = (text: string, replaced: number[][]) =>
  printable(text.replace(EXCESS_MARKS, "$1"), replaced);

type Style = { scale: number; bold: boolean };
type Line = { text: string; font: string; align: ReceiptAlign; x: number };

/**
 * Wraps at the full size. Only a grapheme wider than the line makes the font
 * shrink, and one still too wide becomes an ellipsis so the rest prints.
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
  const cut = Array.from(segmenter.segment(text), ({ segment }) =>
    measure(segment) > maxWidth ? "\u2026" : segment,
  ).join("");
  // Every grapheme now fits, so wrapping cannot fail.
  return { font: ctx.font, lines: wrapText(cut, maxWidth, measure)! };
}

type Extent = { above: number; below: number };

/**
 * Measures how far a line's ink reaches above and below the middle baseline.
 * Read from pixels: measureText leaves out how shaping stacks Thai marks.
 * Each distinct grapheme or joining word is drawn once, on one shared canvas.
 * Those draws sit on the alphabetic baseline, because where "middle" falls
 * depends on every font in the string; the whole line's offset is then applied.
 */
function inkProbe(): (line: Line) => Extent {
  const canvas = createCanvas(1, 1);
  const probe = canvas.getContext("2d");
  const cache = new Map<string, Extent>();

  const scan = (text: string, font: string): Extent => {
    const px = Number.parseFloat(font);
    const height = Math.ceil(px * PROBE_HEIGHT_EM);
    probe.font = font;
    const width = Math.ceil(probe.measureText(text).width + px * 2);
    if (width > canvas.width || height > canvas.height) {
      canvas.width = Math.max(width, canvas.width);
      canvas.height = Math.max(height, canvas.height);
      // Resizing a canvas resets its drawing state.
      probe.font = font;
    }
    probe.textBaseline = "alphabetic";
    probe.clearRect(0, 0, canvas.width, canvas.height);
    const baseline = Math.ceil(height / 2);
    probe.fillText(text, px, baseline);
    const { data } = probe.getImageData(0, 0, width, height);

    let above = -Infinity;
    let below = -Infinity;
    for (let at = 3; at < data.length; at += 4) {
      if (data[at] <= 127) continue;
      const row = Math.floor(at / 4 / width);
      above = Math.max(above, baseline - row);
      below = Math.max(below, row + 1 - baseline);
    }
    return { above, below };
  };

  /** How far the alphabetic baseline lies under the middle one. */
  const baselineDrop = (text: string, font: string): number => {
    probe.font = font;
    probe.textBaseline = "middle";
    const fromMiddle = probe.measureText(text).actualBoundingBoxAscent;
    probe.textBaseline = "alphabetic";
    return probe.measureText(text).actualBoundingBoxAscent - fromMiddle;
  };

  return ({ text, font }) => {
    // Latin ink fits the usual pitch, so only other text is worth probing.
    if (ASCII.test(text)) return { above: 0, below: 0 };
    let above = -Infinity;
    let below = -Infinity;
    const units = text
      .split(" ")
      .flatMap((word) =>
        JOINING.test(word)
          ? [word]
          : Array.from(segmenter.segment(word), ({ segment }) => segment),
      );
    for (const unit of units) {
      if (EM_BOX.test(unit)) continue;
      const key = `${font}\n${unit}`;
      const ink = cache.get(key) ?? scan(unit, font);
      cache.set(key, ink);
      above = Math.max(above, ink.above);
      below = Math.max(below, ink.below);
    }
    const drop = baselineDrop(text, font);
    return { above: above - drop, below: below + drop };
  };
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
    clean(block.text, replaced),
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
  const rightText = clean(block.right, replaced);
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
    clean(block.left, replaced),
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
  const inkExtent = inkProbe();
  let y = PADDING_PX;

  // One pitch for the whole block, so its wrapped lines stay evenly spaced.
  const place = (lines: Line[], scale: number, right?: Line) => {
    let above = (BASE_LINE_PX * scale) / 2;
    let below = above;
    for (const line of right ? [...lines, right] : lines) {
      const ink = inkExtent(line);
      above = Math.max(above, Math.ceil(ink.above) + 1);
      below = Math.max(below, Math.ceil(ink.below) + 1);
    }
    const height = above + below;
    lines.forEach((line, i) => {
      const band = { y: y + above, top: y, height };
      draws.push({ kind: "text", ...line, ...band });
      if (right && i === 0) draws.push({ kind: "text", ...right, ...band });
      y += height;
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
