import type { ReceiptPayload } from "@/lib/receipt-payload";

export type ReceiptVariant = "customer" | "kitchen";
export type PaperWidthMm = 58 | 80;
export type ReceiptSize = "normal" | "large" | "huge";
export type ReceiptAlign = "left" | "center" | "right";

export type ReceiptBlock =
  | {
      kind: "text";
      text: string;
      align: ReceiptAlign;
      size: ReceiptSize;
      bold: boolean;
      indent: number;
    }
  | {
      kind: "row";
      left: string;
      right: string;
      size: ReceiptSize;
      bold: boolean;
    }
  | { kind: "divider" }
  | { kind: "qr"; value: string }
  | { kind: "feed"; lines: number }
  | { kind: "cut" };

export type Receipt = {
  paperWidthMm: PaperWidthMm;
  variant: ReceiptVariant;
  blocks: ReceiptBlock[];
};

export const SIZE_MULTIPLIER: Record<ReceiptSize, number> = {
  normal: 1,
  large: 2,
  huge: 3,
};

const COLUMNS: Record<PaperWidthMm, number> = { 58: 32, 80: 48 };
const TIME_ZONE = "Asia/Singapore";

const WIDE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x1100, 0x115f],
  [0x2e80, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
];

function isWide(char: string): boolean {
  const cp = char.codePointAt(0) ?? 0;
  return WIDE_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);
}

// Marks, joiners and variation selectors draw on the character before them.
const ZERO_WIDTH = /\p{Mark}|\u200D|\p{Variation_Selector}/u;
const EMOJI =
  /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\p{Regional_Indicator}|\u20E3/u;

function graphemes(text: string): string[] {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(text), ({ segment }) => segment);
}

function graphemeCells(grapheme: string): number {
  if (EMOJI.test(grapheme)) return 2;
  let cells = 0;
  for (const char of grapheme) {
    if (!ZERO_WIDTH.test(char)) cells += isWide(char) ? 2 : 1;
  }
  return cells;
}

/** Width in half-width cells: a CJK character or an emoji fills two. */
export function cellCount(text: string): number {
  return graphemes(text).reduce((sum, g) => sum + graphemeCells(g), 0);
}

export function columnsFor(
  paperWidthMm: PaperWidthMm,
  size: ReceiptSize,
): number {
  return Math.floor(COLUMNS[paperWidthMm] / SIZE_MULTIPLIER[size]);
}

/** Greedy wrap that prefers breaking at a space and hard-breaks otherwise. */
export function wrapText(text: string, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line: string[] = [];
    let cells = 0;
    for (const next of graphemes(paragraph)) {
      const nextCells = graphemeCells(next);
      if (cells + nextCells > width) {
        const [done, rest] = splitLine(line, next);
        out.push(done);
        line = rest;
        cells = cellCount(rest.join(""));
      }
      if (line.length > 0 || next !== " ") {
        line.push(next);
        cells += nextCells;
      }
    }
    out.push(line.join("").trimEnd());
  }
  return out;
}

function splitLine(line: string[], next: string): [string, string[]] {
  const space = line.lastIndexOf(" ");
  if (next !== " " && space > 0) {
    return [line.slice(0, space).join("").trimEnd(), line.slice(space + 1)];
  }
  return [line.join("").trimEnd(), []];
}

/**
 * Breaks text and row blocks into lines that fit the character grid, for a
 * printer that draws the text itself.
 */
export function wrapReceiptToCells(receipt: Receipt): Receipt {
  const blocks = receipt.blocks.flatMap((block): ReceiptBlock[] => {
    if (block.kind === "text") {
      const width = columnsFor(receipt.paperWidthMm, block.size) - block.indent;
      return wrapText(block.text, Math.max(width, 4)).map((text) => ({
        ...block,
        text,
      }));
    }
    if (block.kind === "row") {
      const cols = columnsFor(receipt.paperWidthMm, block.size);
      const leftWidth = Math.max(cols - cellCount(block.right) - 1, 8);
      const [first = "", ...rest] = wrapText(block.left, leftWidth);
      return [
        { ...block, left: first },
        ...rest.map((text): ReceiptBlock => ({
          kind: "text",
          text,
          align: "left",
          size: block.size,
          bold: block.bold,
          indent: 2,
        })),
      ];
    }
    return [block];
  });
  return { ...receipt, blocks };
}

function formatTime(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

function money(value: number): string {
  return value.toFixed(2);
}

// Text is left unwrapped: each renderer breaks lines by its own measure.
class Builder {
  readonly blocks: ReceiptBlock[] = [];

  text(
    text: string,
    opts: {
      align?: ReceiptAlign;
      size?: ReceiptSize;
      bold?: boolean;
      indent?: number;
    } = {},
  ): void {
    const { align = "left", size = "normal", bold = false, indent = 0 } = opts;
    this.blocks.push({ kind: "text", text, align, size, bold, indent });
  }

  row(left: string, right: string, size: ReceiptSize, bold = false): void {
    this.blocks.push({ kind: "row", left, right, size, bold });
  }

  divider(): void {
    this.blocks.push({ kind: "divider" });
  }

  feed(lines: number): void {
    this.blocks.push({ kind: "feed", lines });
  }
}

function customerCopy(b: Builder, p: ReceiptPayload): void {
  if (p.vendor_name) {
    b.text(p.vendor_name, { align: "center", size: "large", bold: true });
  }
  b.text(`#${p.order_number}`, { align: "center", size: "huge", bold: true });
  if (p.customer_name) {
    b.text(p.customer_name, { align: "center", size: "large" });
  }
  const time = p.created_at ? formatTime(p.created_at) : null;
  if (time) b.text(time, { align: "center" });
  b.divider();
  for (const item of p.items) {
    const left = `${item.qty} x ${item.name}`;
    if (item.price === undefined) b.text(left);
    else b.row(left, money(item.price), "normal");
    if (item.options) b.text(item.options, { indent: 4 });
  }
  b.divider();
  if (p.total !== undefined) b.row("Total", money(p.total), "normal", true);
  if (p.paid !== undefined) b.text(p.paid ? "Paid" : "Unpaid", { bold: true });
  if (p.notes) b.text(`Note: ${p.notes}`);
  b.divider();
  b.text("Thank you", { align: "center" });
}

function kitchenCopy(b: Builder, p: ReceiptPayload): void {
  b.text("KITCHEN", { align: "center", size: "large", bold: true });
  b.text(`#${p.order_number}`, { align: "center", size: "huge", bold: true });
  if (p.customer_name) {
    b.text(p.customer_name, { align: "center", size: "large" });
  }
  b.divider();
  for (const item of p.items) {
    b.text(`${item.qty} x ${item.name}`, { size: "large", bold: true });
    if (item.options) b.text(item.options, { indent: 4 });
  }
  b.divider();
  if (p.notes) {
    b.text(`NOTE: ${p.notes}`, { size: "large", bold: true });
    b.divider();
  }
  const time = p.created_at ? formatTime(p.created_at) : null;
  if (time) b.text(time, { align: "center" });
}

/** Renderer-neutral receipt; height is whatever the blocks add up to. */
export function buildReceipt(
  payload: ReceiptPayload,
  opts: { variant: ReceiptVariant; paperWidthMm: PaperWidthMm },
): Receipt {
  const b = new Builder();
  if (opts.variant === "kitchen") kitchenCopy(b, payload);
  else customerCopy(b, payload);
  b.feed(3);
  b.blocks.push({ kind: "cut" });
  return {
    paperWidthMm: opts.paperWidthMm,
    variant: opts.variant,
    blocks: b.blocks,
  };
}
