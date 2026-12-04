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

/** Width in half-width cells: a CJK character fills two. */
export function cellCount(text: string): number {
  let cells = 0;
  for (const char of text) cells += isWide(char) ? 2 : 1;
  return cells;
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
    let line = "";
    for (const char of paragraph) {
      if (cellCount(line) + cellCount(char) > width) {
        const [done, rest] = splitLine(line, char);
        out.push(done);
        line = rest;
      }
      if (line !== "" || char !== " ") line += char;
    }
    out.push(line.trimEnd());
  }
  return out;
}

function splitLine(line: string, next: string): [string, string] {
  const space = line.lastIndexOf(" ");
  if (next !== " " && space > 0) {
    return [line.slice(0, space).trimEnd(), line.slice(space + 1)];
  }
  return [line.trimEnd(), ""];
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

class Builder {
  readonly blocks: ReceiptBlock[] = [];

  constructor(private readonly paper: PaperWidthMm) {}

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
    const width = columnsFor(this.paper, size) - indent;
    for (const line of wrapText(text, Math.max(width, 4))) {
      this.blocks.push({ kind: "text", text: line, align, size, bold, indent });
    }
  }

  row(left: string, right: string, size: ReceiptSize, bold = false): void {
    const cols = columnsFor(this.paper, size);
    const leftWidth = Math.max(cols - cellCount(right) - 1, 8);
    const [first = "", ...rest] = wrapText(left, leftWidth);
    this.blocks.push({ kind: "row", left: first, right, size, bold });
    for (const line of rest) {
      this.blocks.push({
        kind: "text",
        text: line,
        align: "left",
        size,
        bold,
        indent: 2,
      });
    }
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
  const b = new Builder(opts.paperWidthMm);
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
