import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import { binarize } from "@/lib/label-raster";
import { mmToPx } from "@/lib/mm";
import {
  printable,
  printFont,
  registerPrintFonts,
  warnUnprintable,
} from "@/lib/print-fonts";
import {
  SIZE_MULTIPLIER,
  columnsFor,
  type PaperWidthMm,
  type Receipt,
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
const MIN_FONT_PX = 12;

/** Proportional glyphs can run wider than the cell grid, so shrink to fit. */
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

function blockHeight(block: ReceiptBlock): number {
  switch (block.kind) {
    case "text":
    case "row":
      return BASE_LINE_PX * SIZE_MULTIPLIER[block.size];
    case "divider":
      return DIVIDER_PX;
    case "feed":
      return BASE_LINE_PX * block.lines;
    default:
      return 0;
  }
}

/**
 * Draws the receipt to a monochrome PNG as tall as its content. QR blocks
 * are skipped (no QR encoder is bundled); the Feie markup prints them natively.
 */
export async function rasterizeReceipt(receipt: Receipt): Promise<Buffer> {
  registerPrintFonts();

  const width = receiptWidthPx(receipt.paperWidthMm);
  const height =
    PADDING_PX * 2 + receipt.blocks.reduce((h, b) => h + blockHeight(b), 0);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "black";
  ctx.textBaseline = "middle";

  const cellPx = width / columnsFor(receipt.paperWidthMm, "normal");
  let y = PADDING_PX;
  const replaced: number[][] = [];
  for (const block of receipt.blocks) {
    const h = blockHeight(block);
    const mid = y + h / 2;
    if (block.kind === "divider") {
      ctx.fillRect(0, mid - 1, width, 2);
    } else if (block.kind === "text") {
      const scale = SIZE_MULTIPLIER[block.size];
      const indentPx = block.indent * cellPx * scale;
      const text = printable(block.text, replaced);
      ctx.font = fitFont(
        ctx,
        text,
        { scale, bold: block.bold },
        width - indentPx,
      );
      ctx.textAlign = block.align;
      const anchor = { left: indentPx, center: width / 2, right: width };
      ctx.fillText(text, anchor[block.align], mid);
    } else if (block.kind === "row") {
      const scale = SIZE_MULTIPLIER[block.size];
      const right = printable(block.right, replaced);
      const left = printable(block.left, replaced);
      ctx.font = fitFont(ctx, right, { scale, bold: block.bold }, width);
      const rightWidth = ctx.measureText(right).width;
      ctx.textAlign = "right";
      ctx.fillText(right, width, mid);
      ctx.font = fitFont(
        ctx,
        left,
        { scale, bold: block.bold },
        width - rightWidth - ROW_GAP_PX,
      );
      ctx.textAlign = "left";
      ctx.fillText(left, 0, mid);
    }
    y += h;
  }

  warnUnprintable(replaced);
  binarize(ctx, width, height);
  return canvas.toBuffer("image/png");
}
