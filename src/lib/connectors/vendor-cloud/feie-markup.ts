import type { LabelElement, LabelLayout } from "@/lib/label-layout";
import {
  cellCount as receiptCells,
  columnsFor,
  wrapReceiptToCells,
  type PaperWidthMm,
  type Receipt,
  type ReceiptBlock,
} from "@/lib/receipt-layout";

export const FEIE_DOTS_PER_MM = 8;
export const FEIE_CONTENT_LIMIT = 5000;

const MAGNIFICATION: Record<"sm" | "md" | "lg" | "xl", number> = {
  sm: 1,
  md: 2,
  lg: 3,
  xl: 4,
};

/**
 * Feie's built-in font 12, its Simplified Chinese 24x24 font, which also
 * covers Latin text. The printer renders text itself, which is why this
 * driver sends markup rather than the PNG the raster drivers use: its
 * <IMG> tag only accepts a square image of at most 224 px, far too small
 * for a whole label.
 */
const FONT = "12";

/**
 * A Latin character's width in dots at magnification 1 (half of the 24 dot
 * cell a Chinese character fills), used only to approximate centred and
 * right-aligned text: Feie has no alignment attribute, so alignment
 * becomes an x offset.
 */
const CHAR_WIDTH_DOTS = 12;

const WIDE_CHAR = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u;

/** Text width in half-width cells: a CJK character fills two. */
function cellCount(text: string): number {
  let cells = 0;
  for (const char of text) cells += WIDE_CHAR.test(char) ? 2 : 1;
  return cells;
}

function dots(mm: number): number {
  return Math.round(mm * FEIE_DOTS_PER_MM);
}

function escapeMarkup(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Longest name, item or options line, in UTF-16 units, that a ticket carries. */
export const FEIE_MAX_LABEL_CHARS = 22;

const CUT_BLOCKS = new Set(["name", "item", "options"]);

// The limit counts UTF-16 units, but the cut falls between graphemes so an
// emoji or combined character is never printed in half.
function truncate(text: string): string {
  if (text.length <= FEIE_MAX_LABEL_CHARS) return text;
  let kept = "";
  for (const { segment } of new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  }).segment(text)) {
    if (kept.length + segment.length > FEIE_MAX_LABEL_CHARS - 1) break;
    kept += segment;
  }
  return `${kept}…`;
}

function alignedX(element: Extract<LabelElement, { kind: "text" }>): number {
  const widthDots =
    cellCount(element.text) * CHAR_WIDTH_DOTS * MAGNIFICATION[element.size];
  const x = dots(element.xMm);

  if (element.align === "center") return Math.max(0, x - widthDots / 2);
  if (element.align === "right") return Math.max(0, x - widthDots);
  return x;
}

function renderElement(element: LabelElement): string {
  if (element.kind === "qr") {
    return `<QR x="${dots(element.xMm)}" y="${dots(element.yMm)}" e="L" w="${Math.max(
      1,
      Math.round(element.sizeMm / 2),
    )}">${escapeMarkup(element.value)}</QR>`;
  }

  const magnification = MAGNIFICATION[element.size];
  const text = CUT_BLOCKS.has(element.block ?? "")
    ? truncate(element.text)
    : element.text;
  return `<TEXT x="${Math.round(alignedX({ ...element, text }))}" y="${dots(
    element.yMm,
  )}" font="${FONT}" w="${magnification}" h="${magnification}" r="0">${escapeMarkup(
    text,
  )}</TEXT>`;
}

/**
 * Translates a label layout into Feie's tag language. Coordinates are dots
 * (8 per millimetre); the label size stays in millimetres, which is what
 * <SIZE> expects. Elements are dropped whole if the markup would exceed
 * Feie's byte limit, since a truncated tag would print as garbage.
 */
export function toFeieMarkup(layout: LabelLayout): string {
  const header = `<SIZE>${layout.widthMm},${layout.heightMm}</SIZE><GAP>2,0</GAP><DIRECTION>1</DIRECTION>`;

  let markup = header;
  for (const element of layout.elements) {
    const next = markup + renderElement(element);
    if (Buffer.byteLength(next, "utf8") > FEIE_CONTENT_LIMIT) break;
    markup = next;
  }
  return markup;
}

function receiptLine(block: ReceiptBlock, paper: PaperWidthMm): string {
  if (block.kind === "divider") {
    return `${"-".repeat(columnsFor(paper, "normal"))}<BR>`;
  }
  if (block.kind === "feed") return "<BR>".repeat(block.lines);
  if (block.kind === "cut") return "<CUT>";
  if (block.kind === "qr") return `<QR>${escapeMarkup(block.value)}</QR>`;

  // Feie has one double size, so "huge" prints at the same width as "large".
  const cols = columnsFor(paper, block.size === "normal" ? "normal" : "large");
  const big = block.size !== "normal";
  const wrap = (inner: string) => {
    const bolded = block.bold && !big ? `<BOLD>${inner}</BOLD>` : inner;
    return big ? `<B>${bolded}</B>` : bolded;
  };

  if (block.kind === "row") {
    const gap = Math.max(
      1,
      cols - receiptCells(block.left) - receiptCells(block.right),
    );
    const line =
      escapeMarkup(block.left) + " ".repeat(gap) + escapeMarkup(block.right);
    return wrap(line) + "<BR>";
  }

  const body = escapeMarkup(block.text);
  if (block.align === "center") {
    const inner = block.bold && !big ? `<BOLD>${body}</BOLD>` : body;
    const [open, close] = big ? ["<CB>", "</CB>"] : ["<C>", "</C>"];
    return open + inner + close + "<BR>";
  }
  const pad =
    block.align === "right" ? cols - receiptCells(block.text) : block.indent;
  return wrap(" ".repeat(Math.max(0, pad)) + body) + "<BR>";
}

// A split part stays under Feie's limit with some room to spare. Five parts
// bounds the time one send takes and the paper a runaway order can use.
const PART_LIMIT = 4800;
export const MAX_PARTS = 5;

function partHeader(part: number, total: number): string {
  return `(${part}/${total})<BR>`;
}

/**
 * Receipt ticket in Feie's text tags, one line per block. A ticket over the
 * content limit comes back as numbered parts, split between lines. Returns
 * null when it cannot be printed whole, so that nothing is sent.
 */
export function toFeieReceiptMarkup(unwrapped: Receipt): string[] | null {
  const receipt = wrapReceiptToCells(unwrapped);
  const lines = receipt.blocks.map((block) =>
    receiptLine(block, receipt.paperWidthMm),
  );
  // The feed and cut travel with the last printed line, so no part is ever
  // only blank paper.
  const units = [...lines.slice(0, -3), lines.slice(-3).join("")].map(
    (text) => ({ text, bytes: Buffer.byteLength(text, "utf8") }),
  );

  const size = units.reduce((sum, unit) => sum + unit.bytes, 0);
  if (size <= FEIE_CONTENT_LIMIT) return [lines.join("")];

  const room =
    PART_LIMIT - Buffer.byteLength(partHeader(MAX_PARTS, MAX_PARTS), "utf8");
  const bodies: string[] = [];
  let body = "";
  let used = 0;
  for (const unit of units) {
    if (unit.bytes > room) return null;
    if (used + unit.bytes > room) {
      bodies.push(body);
      body = "";
      used = 0;
    }
    body += unit.text;
    used += unit.bytes;
  }
  bodies.push(body);
  if (bodies.length > MAX_PARTS) return null;

  return bodies.map((text, i) => partHeader(i + 1, bodies.length) + text);
}
