import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import {
  LABEL_MARGIN_MM,
  type LabelBlock,
  type LabelElement,
  type LabelLayout,
} from "@/lib/label-layout";
import { mmToPx } from "@/lib/mm";
import {
  printable,
  printFont,
  registerPrintFonts,
  warnUnprintable,
} from "@/lib/print-fonts";
import { needsBoldFace } from "@/lib/print-legibility";
import { ellipsize, joinLines, wrapText } from "@/lib/text-fit";

const SIZE_SCALE: Record<"sm" | "md" | "lg" | "xl", number> = {
  sm: 0.08,
  md: 0.12,
  lg: 0.18,
  xl: 0.3,
};

export { mmToPx };

/** The smallest text that stays readable on a thermal label. */
const MIN_TEXT_MM = 2.5;
const LINE_PITCH = 1.2;
const SECONDARY_WIDTH_RATIO = 0.09;
const ORDER_FILL = 0.9;
const ORDER_SAMPLE = `#${"0".repeat(4)}`;
const STACK: LabelBlock[] = [
  "order",
  "queue",
  "name",
  "item",
  "options",
  "index",
];

type TextElement = Extract<LabelElement, { kind: "text" }>;

export type PlacedBlock = {
  block: LabelBlock;
  lines: string[];
  fontPx: number;
  bold: boolean;
  align: TextElement["align"];
  xPx: number;
  topPx: number;
  lineHeightPx: number;
  widthPx: number;
};

type Draft = {
  block: LabelBlock;
  text: string;
  bold: boolean;
  align: TextElement["align"];
  xPx: number;
  widthPx: number;
  maxLines: number;
  /** The largest size that needs no cut; `px` goes below it to save height. */
  fittedPx: number;
  px: number;
};

type LinesAt = (draft: Draft) => string[];

const lineHeight = (px: number) => Math.ceil(px * LINE_PITCH);
const boldAt = (bold: boolean, px: number) =>
  needsBoldFace({ bold, designPx: px, scale: 1 });

function textTools(ctx: SKRSContext2D, floorPx: number) {
  const measure = (text: string) => ctx.measureText(text).width;
  const setSize = (bold: boolean, px: number) => {
    ctx.font = printFont(px, boldAt(bold, px));
  };

  // Fitting asks for the same lines many times, and wrapping is the slow part.
  const cache = new Map<string, string[]>();
  const wrapAt = (draft: Draft): string[] => {
    const { text, widthPx, maxLines } = draft;
    setSize(draft.bold, draft.px);
    const wrapped = wrapText(text, widthPx, measure);
    if (wrapped && wrapped.length <= maxLines) return wrapped;
    if (!wrapped || maxLines === 1) return [ellipsize(text, widthPx, measure)];
    const kept = wrapped.slice(0, maxLines);
    // Greedy wrapping means one more line is already too wide to keep.
    const rest = wrapped.slice(maxLines - 1, maxLines + 1).reduce(joinLines);
    kept[maxLines - 1] = ellipsize(rest, widthPx, measure);
    return kept;
  };

  const linesAt = (draft: Draft): string[] => {
    const key = `${draft.block}:${draft.px}:${draft.maxLines}`;
    const lines = cache.get(key) ?? wrapAt(draft);
    cache.set(key, lines);
    return lines;
  };

  const fittedSize = (draft: Draft, startPx: number): number => {
    for (let px = startPx; px > floorPx; px--) {
      setSize(draft.bold, px);
      const wrapped = wrapText(draft.text, draft.widthPx, measure);
      if (wrapped && wrapped.length <= draft.maxLines) return px;
    }
    return floorPx;
  };

  return { measure, setSize, linesAt, fittedSize };
}

const stackHeight = (drafts: Draft[], linesAt: LinesAt) =>
  drafts.reduce(
    (sum, draft) => sum + linesAt(draft).length * lineHeight(draft.px),
    0,
  );

/** Shrinks towards the floor, the order number last since staff call it out. */
function shrinkToFit(drafts: Draft[], floorPx: number, fits: () => boolean) {
  const order = drafts.find((draft) => draft.block === "order");
  const others = drafts.filter((draft) => draft !== order);
  for (
    let cap = Math.max(floorPx, ...others.map((d) => d.fittedPx)) - 1;
    cap >= floorPx && !fits();
    cap--
  ) {
    for (const draft of others) draft.px = Math.min(draft.fittedPx, cap);
  }
  while (order && order.px > floorPx && !fits()) order.px--;
}

/** Gives up the least important content first until the blocks fit. */
function cutToFit(
  drafts: Draft[],
  availablePx: number,
  linesAt: LinesAt,
): Draft[] {
  let kept = drafts;
  const fits = () => stackHeight(kept, linesAt) <= availablePx;
  const find = (block: LabelBlock) => kept.find((d) => d.block === block);
  const oneLine = (block: LabelBlock) => {
    const draft = find(block);
    if (draft) draft.maxLines = 1;
  };
  const drop = (block: LabelBlock) => {
    kept = kept.filter((draft) => draft.block !== block);
  };
  const fillOptions = () => {
    const options = find("options");
    if (!options) return;
    const others = kept.filter((draft) => draft !== options);
    const room = availablePx - stackHeight(others, linesAt);
    options.maxLines = Math.max(1, Math.floor(room / lineHeight(options.px)));
  };
  // Nothing may overlap, so a label too small even without options loses the
  // item and name too; the order number and index always stay.
  const cuts = [
    () => {},
    () => oneLine("item"),
    () => oneLine("name"),
    () => drop("queue"),
    () => drop("options"),
    () => drop("item"),
    () => drop("name"),
  ];
  for (const cut of cuts) {
    cut();
    fillOptions();
    if (fits()) break;
  }

  // A dropped block can leave room to give the order number its size back.
  const order = find("order");
  if (order) {
    const floored = order.px;
    for (order.px = order.fittedPx; order.px > floored; order.px--) {
      if (fits()) break;
    }
  }
  return kept;
}

/** Every block shrinks to the floor before any of its text is lost. */
function fitHeight(
  drafts: Draft[],
  availablePx: number,
  floorPx: number,
  linesAt: LinesAt,
): Draft[] {
  const fits = () => stackHeight(drafts, linesAt) <= availablePx;
  shrinkToFit(drafts, floorPx, fits);
  return fits() ? drafts : cutToFit(drafts, availablePx, linesAt);
}

/**
 * Where each marked text of a layout prints, in dots: stacked in reading
 * order, centred vertically, and sized so that nothing leaves the label.
 */
export function layoutLabelBlocks(
  layout: LabelLayout,
  dpi: number,
  replaced?: number[][],
): PlacedBlock[] {
  registerPrintFonts();
  const width = mmToPx(layout.widthMm, dpi);
  const height = mmToPx(layout.heightMm, dpi);
  const margin = mmToPx(LABEL_MARGIN_MM, dpi);
  const floorPx = mmToPx(MIN_TEXT_MM, dpi);
  const ctx = createCanvas(1, 1).getContext("2d");
  const { measure, setSize, linesAt, fittedSize } = textTools(ctx, floorPx);

  const drafts: Draft[] = [];
  for (const element of layout.elements) {
    if (element.kind !== "text" || !element.block) continue;
    const joined = element.text
      .split(/\r?\n/)
      .map((part) => part.trim())
      .filter(Boolean)
      .join(element.block === "options" ? ", " : " ");
    if (!joined) continue;

    const widthPx = element.widthMm
      ? mmToPx(element.widthMm, dpi)
      : width - margin * 2;
    const draft: Draft = {
      block: element.block,
      text: printable(joined, replaced),
      bold: element.bold,
      align: element.align,
      xPx: mmToPx(element.xMm, dpi),
      widthPx,
      maxLines: element.maxLines ?? Infinity,
      fittedPx: floorPx,
      px: floorPx,
    };

    let cap = width * SECONDARY_WIDTH_RATIO;
    if (element.block === "order") {
      setSize(true, 100);
      cap = (widthPx * ORDER_FILL * 100) / measure(ORDER_SAMPLE);
    }
    const start = Math.round(Math.min(height * SIZE_SCALE[element.size], cap));
    draft.fittedPx = fittedSize(draft, Math.max(floorPx, start));
    draft.px = draft.fittedPx;
    drafts.push(draft);
  }

  drafts.sort((a, b) => STACK.indexOf(a.block) - STACK.indexOf(b.block));
  const available = height - margin * 2;
  const stacked = fitHeight(drafts, available, floorPx, linesAt).map(
    (draft) => ({ draft, lines: linesAt(draft) }),
  );
  const total = stackHeight(
    stacked.map(({ draft }) => draft),
    linesAt,
  );

  let top = margin + Math.floor((available - total) / 2);
  return stacked.map(({ draft, lines }) => {
    const placed: PlacedBlock = {
      block: draft.block,
      lines,
      fontPx: draft.px,
      bold: boldAt(draft.bold, draft.px),
      align: draft.align,
      xPx: draft.xPx,
      topPx: top,
      lineHeightPx: lineHeight(draft.px),
      widthPx: draft.widthPx,
    };
    top += lines.length * placed.lineHeightPx;
    return placed;
  });
}

/** Forces every pixel to pure black or white in place. */
export function binarize(
  ctx: SKRSContext2D,
  width: number,
  height: number,
): void {
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const luminance =
      0.299 * image.data[i] +
      0.587 * image.data[i + 1] +
      0.114 * image.data[i + 2];
    const value = luminance < 128 ? 0 : 255;
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * Draws a layout to a monochrome PNG. Every pixel ends pure black or pure
 * white, since a thermal head has no grey: leaving anti-aliased edges in
 * makes small text look muddy once the driver thresholds it itself.
 */
export async function rasterizeLayout(
  layout: LabelLayout,
  dpi: number,
): Promise<Buffer> {
  registerPrintFonts();

  const width = mmToPx(layout.widthMm, dpi);
  const height = mmToPx(layout.heightMm, dpi);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "black";
  ctx.textBaseline = "middle";

  const replaced: number[][] = [];
  for (const element of layout.elements) {
    if (element.kind !== "text" || element.block) continue;
    const fontPx = Math.round(height * SIZE_SCALE[element.size]);
    ctx.font = printFont(fontPx, element.bold);
    const text = printable(element.text, replaced);
    ctx.textAlign = element.align;
    ctx.fillText(text, mmToPx(element.xMm, dpi), mmToPx(element.yMm, dpi));
  }

  for (const placed of layoutLabelBlocks(layout, dpi, replaced)) {
    ctx.font = printFont(placed.fontPx, placed.bold);
    ctx.textAlign = placed.align;
    placed.lines.forEach((line, i) => {
      const y = placed.topPx + placed.lineHeightPx * (i + 0.5);
      ctx.fillText(line, placed.xPx, y);
    });
  }

  warnUnprintable(replaced);
  binarize(ctx, width, height);

  return canvas.toBuffer("image/png");
}
