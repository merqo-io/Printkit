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
const ORDER_FILL = 0.9;
const ORDER_SAMPLE = `#${"0".repeat(4)}`;
/** Space kept between the two groups when a label can spare it. */
const GROUP_GAP_MM = 0.5;
/** Least space between the queue and the unit position sharing a row. */
const ROW_GAP_MM = 1;

const TOP_GROUP: LabelBlock[] = ["queue", "index", "item", "options"];
const STACK: LabelBlock[] = [...TOP_GROUP, "order", "name"];

/** Starting size as shares of the label's height and width; the smaller wins. */
type Share = { height: number; width: number };
// The shares are the dots chosen for 50 x 30 mm (240 dots high) and 40 x 60 mm
// (320 dots wide) stickers at 203 dpi.
const share = (on50x30: number, on40x60: number): Share => ({
  height: on50x30 / 240,
  width: on40x60 / 320,
});
const ROW_SHARE = share(22, 28);
const ITEM_SHARE = share(32, 42);
const SMALL_SHARE = share(22, 29);
const START: Record<LabelBlock, Share> = {
  queue: ROW_SHARE,
  index: ROW_SHARE,
  item: ITEM_SHARE,
  options: SMALL_SHARE,
  order: share(46, 76),
  name: SMALL_SHARE,
};
// A label without an item has room for a larger order number and name.
const START_WITHOUT_ITEM: Record<LabelBlock, Share> = {
  ...START,
  order: { height: 0.3, width: 0.3 },
  name: ITEM_SHARE,
};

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
  /** Set on a queue too wide to sit beside the unit position. */
  ownRow?: boolean;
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

const sharesRow = (drafts: Draft[]) =>
  drafts.some((draft) => draft.block === "queue" && !draft.ownRow) &&
  drafts.some((draft) => draft.block === "index");

// A unit position on the queue's row adds no height of its own.
function stackHeight(drafts: Draft[], { linesAt, pitchAt }: Metrics): number {
  const shared = sharesRow(drafts);
  return drafts.reduce(
    (sum, draft) =>
      shared && draft.block === "index"
        ? sum
        : sum + linesAt(draft).length * pitchAt(draft),
    0,
  );
}

/**
 * Shrinks towards the floor: the small texts first, then the item, and the
 * order number last since staff call it out.
 */
function shrinkToFit(drafts: Draft[], floorPx: number, fits: () => boolean) {
  const item = drafts.find((draft) => draft.block === "item");
  const order = drafts.find((draft) => draft.block === "order");
  const others = drafts.filter((draft) => draft !== item && draft !== order);
  for (
    let cap = Math.max(floorPx, ...others.map((d) => d.fittedPx)) - 1;
    cap >= floorPx && !fits();
    cap--
  ) {
    for (const draft of others) draft.px = Math.min(draft.fittedPx, cap);
  }
  for (const draft of [item, order]) {
    while (draft && draft.px > floorPx && !fits()) draft.px--;
  }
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
  // item and name too; the order number and index always stay. A queue that
  // shares its row with the index stays, as dropping it would free no height.
  const cuts = [
    () => {},
    () => oneLine("item"),
    () => oneLine("name"),
    () => {
      if (!sharesRow(kept)) drop("queue");
    },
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

type Frame = {
  dpi: number;
  width: number;
  height: number;
  margin: number;
  floorPx: number;
  shares: Record<LabelBlock, Share>;
};

/** Each marked text of a layout at the largest size that needs no cut. */
function draftBlocks(
  layout: LabelLayout,
  { dpi, width, height, margin, floorPx, shares }: Frame,
  { measure, setSize, fittedSize }: ReturnType<typeof textTools>,
  replaced?: number[][],
): Draft[] {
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

    const { height: byHeight, width: byWidth } = shares[element.block];
    let start = Math.min(height * byHeight, width * byWidth);
    if (element.block === "order") {
      setSize(true, 100);
      const sample = measure(ORDER_SAMPLE);
      start = Math.min(start, (widthPx * ORDER_FILL * 100) / sample);
    }
    draft.fittedPx = fittedSize(draft, Math.max(floorPx, Math.round(start)));
    draft.px = draft.fittedPx;
    drafts.push(draft);
  }
  return drafts;
}

/**
 * Keeps the queue and the unit position apart: they share a row at the largest
 * size up to which they never meet, and otherwise the queue takes its own.
 */
function fitRow(
  drafts: Draft[],
  row: { widthPx: number; gapPx: number; floorPx: number },
  {
    measure,
    setSize,
  }: Pick<ReturnType<typeof textTools>, "measure" | "setSize">,
): void {
  const { widthPx, gapPx, floorPx } = row;
  const queue = drafts.find((draft) => draft.block === "queue");
  const index = drafts.find((draft) => draft.block === "index");
  if (!queue || !index) return;

  const widthAt = (draft: Draft, px: number) => {
    setSize(draft.bold, px);
    return measure(draft.text);
  };
  const fits = (px: number) =>
    widthAt(queue, px) + gapPx + widthAt(index, px) <= widthPx;
  if (!fits(floorPx)) {
    queue.ownRow = true;
    return;
  }
  // Counting up, since text shrinking into the bold face gets wider and any
  // later, smaller size must still fit.
  const largest = Math.min(queue.px, index.px);
  let px = floorPx;
  while (px < largest && fits(px + 1)) px++;
  queue.px = queue.fittedPx = index.px = index.fittedPx = px;
}

/**
 * Where each marked text of a layout prints, in dots, in reading order: the
 * top group hangs from the top margin and the order number group stands on the
 * bottom one, sized so that nothing leaves the label or overlaps.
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
  const tools = textTools(ctx, floorPx);
  const { linesAt, pitchAt } = tools;
  const metrics = { linesAt, pitchAt };

  const hasItem = layout.elements.some(
    (element) => element.kind === "text" && element.block === "item",
  );
  const frame = {
    dpi,
    width,
    height,
    margin,
    floorPx,
    shares: hasItem ? START : START_WITHOUT_ITEM,
  };
  const drafts = draftBlocks(layout, frame, tools, replaced);

  drafts.sort((a, b) => STACK.indexOf(a.block) - STACK.indexOf(b.block));
  const row = {
    widthPx: width - margin * 2,
    gapPx: mmToPx(ROW_GAP_MM, dpi),
    floorPx,
  };
  fitRow(drafts, row, tools);

  const isTop = (draft: Draft) => TOP_GROUP.includes(draft.block);
  const available = height - margin * 2;
  const gap = mmToPx(GROUP_GAP_MM, dpi);
  // The gap is given up, rather than any text, on a label too small for both.
  const smallest = drafts.map((draft) => ({ ...draft, px: floorPx }));
  const spare =
    drafts.some(isTop) && stackHeight(smallest, metrics) + gap <= available;
  const kept = fitHeight(
    drafts,
    spare ? available - gap : available,
    floorPx,
    metrics,
  );

  const place = (draft: Draft, topPx: number): PlacedBlock => ({
    block: draft.block,
    lines: linesAt(draft),
    fontPx: draft.px,
    bold: boldAt(draft.bold, draft.px),
    align: draft.align,
    xPx: draft.xPx,
    topPx,
    lineHeightPx: pitchAt(draft),
    widthPx: draft.widthPx,
  });

  let top = margin;
  const upper = kept.filter(isTop).map((draft) => {
    const placed = place(draft, top);
    const sharesNext = draft.block === "queue" && sharesRow(kept);
    if (!sharesNext) top += placed.lines.length * placed.lineHeightPx;
    return placed;
  });

  const lower = kept.filter((draft) => !isTop(draft));
  const free = height - margin - top - stackHeight(lower, metrics);
  // With no item there is no upper body to balance, so the order number sits
  // in the middle of what the row leaves.
  let next = top + (hasItem ? free : Math.floor(free / 2));
  return [
    ...upper,
    ...lower.map((draft) => {
      const placed = place(draft, next);
      next += placed.lines.length * placed.lineHeightPx;
      return placed;
    }),
  ];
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
