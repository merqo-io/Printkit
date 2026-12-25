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
/** Ink reaching further than this from its middle, in ems, is beyond Latin's. */
const LATIN_INK_EM = 0.65;
const INK_PROBE_PX = 40;
/** Allows for Latin ink on a neighbouring line reaching past half its pitch. */
const TALL_LINE_GAP_EM = 0.1;
const NON_LATIN = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;
/** Far more than any label can show; bounds the work one payload can cause. */
const MAX_BLOCK_GRAPHEMES = 500;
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

type Metrics = {
  linesAt: (draft: Draft) => string[];
  pitchAt: (draft: Draft) => number;
};

// The ellipsis stands for the dropped text wherever the kept end is drawn.
function capText(text: string): string {
  let count = 0;
  for (const { index } of new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  }).segment(text)) {
    if (count++ === MAX_BLOCK_GRAPHEMES)
      return `${text.slice(0, index).trimEnd()}…`;
  }
  return text;
}
const boldAt = (bold: boolean, px: number) =>
  needsBoldFace({ bold, designPx: px, scale: 1 });

/**
 * How far the drawn ink reaches above or below the middle baseline, in ems.
 * Read from pixels: measureText leaves out how shaping stacks Thai marks.
 */
function inkReach(text: string, bold: boolean): number {
  const height = INK_PROBE_PX * 4;
  const canvas = createCanvas(1, height);
  const probe = canvas.getContext("2d");
  probe.font = printFont(INK_PROBE_PX, bold);
  canvas.width = Math.ceil(probe.measureText(text).width) + INK_PROBE_PX * 2;
  // Resizing a canvas resets its drawing state.
  probe.font = printFont(INK_PROBE_PX, bold);
  probe.textBaseline = "middle";
  probe.fillText(text, INK_PROBE_PX, height / 2);
  const { data } = probe.getImageData(0, 0, canvas.width, height);

  let reach = 0;
  for (let at = 3; at < data.length; at += 4) {
    if (data[at] <= 127) continue;
    const row = Math.floor(at / 4 / canvas.width);
    reach = Math.max(reach, height / 2 - row, row + 1 - height / 2);
  }
  return reach / INK_PROBE_PX;
}

function textTools(ctx: SKRSContext2D, floorPx: number) {
  const measure = (text: string) => ctx.measureText(text).width;
  const setSize = (bold: boolean, px: number) => {
    ctx.font = printFont(px, boldAt(bold, px));
  };

  // Fitting asks for the same lines many times, and wrapping is the slow part.
  const cache = new Map<string, string[]>();
  // Wrapping drops only the spaces at line breaks, so text this much wider
  // than its lines together cannot fit and is not worth wrapping.
  const fitting = ({ text, widthPx, maxLines }: Draft): string[] | null => {
    if (maxLines !== Infinity && measure(text) > widthPx * (maxLines + 1))
      return null;
    const wrapped = wrapText(text, widthPx, measure);
    return wrapped && wrapped.length <= maxLines ? wrapped : null;
  };

  const wrapAt = (draft: Draft): string[] => {
    const { text, widthPx, maxLines } = draft;
    setSize(draft.bold, draft.px);
    const whole = fitting(draft);
    if (whole) return whole;
    const wrapped = maxLines > 1 ? wrapText(text, widthPx, measure) : null;
    if (!wrapped) return [ellipsize(text, widthPx, measure)];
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

  // Stacked marks, as in Thai and Tamil, reach into a line of Latin pitch.
  const reaches = new Map<Draft, number>();
  const pitchAt = (draft: Draft): number => {
    const { text, px, bold } = draft;
    const usual = Math.ceil(px * LINE_PITCH);
    if (!NON_LATIN.test(text)) return usual;
    const reach = reaches.get(draft) ?? inkReach(text, boldAt(bold, px));
    reaches.set(draft, reach);
    if (reach <= LATIN_INK_EM) return usual;
    return Math.ceil(px * (reach * 2 + TALL_LINE_GAP_EM)) + 1;
  };

  const fittedSize = (draft: Draft, startPx: number): number => {
    for (let px = startPx; px > floorPx; px--) {
      setSize(draft.bold, px);
      if (fitting(draft)) return px;
    }
    return floorPx;
  };

  return { measure, setSize, linesAt, pitchAt, fittedSize };
}

const stackHeight = (drafts: Draft[], { linesAt, pitchAt }: Metrics) =>
  drafts.reduce(
    (sum, draft) => sum + linesAt(draft).length * pitchAt(draft),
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
  metrics: Metrics,
): Draft[] {
  let kept = drafts;
  const fits = () => stackHeight(kept, metrics) <= availablePx;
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
    const room = availablePx - stackHeight(others, metrics);
    const lines = Math.floor(room / metrics.pitchAt(options));
    options.maxLines = Math.max(1, lines);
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
  metrics: Metrics,
): Draft[] {
  const fits = () => stackHeight(drafts, metrics) <= availablePx;
  shrinkToFit(drafts, floorPx, fits);
  return fits() ? drafts : cutToFit(drafts, availablePx, metrics);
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
  const { measure, setSize, linesAt, pitchAt, fittedSize } = textTools(
    ctx,
    floorPx,
  );
  const metrics = { linesAt, pitchAt };

  const drafts: Draft[] = [];
  for (const element of layout.elements) {
    if (element.kind !== "text" || !element.block) continue;
    const joined = element.text
      .split(/\r?\n/)
      .map((part) => part.trim())
      .filter(Boolean)
      .join(element.block === "options" ? ", " : " ")
      .replace(/\s+/g, " ");
    if (!joined) continue;

    const widthPx = element.widthMm
      ? mmToPx(element.widthMm, dpi)
      : width - margin * 2;
    const draft: Draft = {
      block: element.block,
      text: printable(capText(joined), replaced),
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
  const kept = fitHeight(drafts, available, floorPx, metrics);
  const stacked = kept.map((draft) => ({ draft, lines: linesAt(draft) }));
  const total = stackHeight(kept, metrics);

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
      lineHeightPx: pitchAt(draft),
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
