import path from "node:path";
import { createCanvas, GlobalFonts, type Image } from "@napi-rs/canvas";
import {
  MIN_FONT_MM,
  stickerTemplateSchema,
  type StickerTemplate,
} from "@/lib/sticker-template";
import { fillInk, textInk } from "@/lib/sticker-color";
import { mmToPx } from "@/lib/mm";
import { needsBoldFace } from "@/lib/print-legibility";
import { drawLogoBitmap } from "@/lib/sticker-logo-bitmap";

const NORMAL = "StickerTemplateNormal";
const BOLD = "StickerTemplateBold";
const CJK = "StickerTemplateCJK";

const MIN_FONT_RATIO = 0.6;
let ready = false;

function ensureFonts() {
  if (ready) return;
  const dir = path.join(process.cwd(), "src/assets/fonts");
  if (
    !GlobalFonts.registerFromPath(
      path.join(dir, "NotoSans-Regular.ttf"),
      NORMAL,
    ) ||
    !GlobalFonts.registerFromPath(path.join(dir, "NotoSans-Bold.ttf"), BOLD) ||
    !GlobalFonts.registerFromPath(path.join(dir, "NotoSansSC-Regular.otf"), CJK)
  ) {
    throw new Error("Sticker fonts could not be loaded");
  }
  ready = true;
}

export type StickerValues = Partial<
  Record<
    | "order_number"
    | "customer_name"
    | "item_name"
    | "item_options"
    | "unit_position"
    | "queue_position"
    | "booth_name",
    string
  >
>;
export type OverflowMode = "reject" | "fit";
export type StickerRenderResult =
  | { ok: true; png: Buffer }
  | {
      ok: false;
      error: "invalid_template" | "text_overflow";
      elementId?: string;
    };

function splitLongWord(
  word: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] | null {
  const parts: string[] = [];
  let part = "";
  const graphemes = new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  }).segment(word);
  for (const { segment } of graphemes) {
    if (measure(segment) > maxWidth) return null;
    if (part && measure(part + segment) > maxWidth) {
      parts.push(part);
      part = segment;
    } else part += segment;
  }
  if (part) parts.push(part);
  return parts;
}

function wrapParagraph(
  paragraph: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] | null {
  const lines: string[] = [];
  let line = "";
  for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
    if (measure(word) > maxWidth) {
      if (line) lines.push(line);
      const parts = splitLongWord(word, maxWidth, measure);
      if (!parts) return null;
      lines.push(...parts.slice(0, -1));
      line = parts.at(-1) ?? "";
      continue;
    }
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= maxWidth) line = candidate;
    else {
      lines.push(line);
      line = word;
    }
  }
  lines.push(line);
  return lines;
}

function wrapText(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] | null {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const wrapped = wrapParagraph(paragraph, maxWidth, measure);
    if (!wrapped) return null;
    lines.push(...wrapped);
  }
  return lines;
}

// Drops whole graphemes so an emoji or combined character is never cut in half.
function ellipsize(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string {
  const graphemes = [
    ...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
  ].map((part) => part.segment);
  while (graphemes.length && measure(`${graphemes.join("")}…`) > maxWidth)
    graphemes.pop();
  const kept = graphemes.join("").trimEnd();
  return measure(`${kept}…`) <= maxWidth ? `${kept}…` : "";
}

const CJK_CHAR =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

// CJK lines were split without whitespace, so rejoining them must not add one.
export function joinLines(last: string, rest: string): string {
  const unspaced =
    CJK_CHAR.test(last.slice(-1)) || CJK_CHAR.test(rest.slice(0, 1));
  return unspaced ? `${last}${rest}` : `${last} ${rest}`;
}

type Measure = (text: string) => number;
type Fitted = { fontSize: number; lineHeight: number; lines: string[] };

// Wrap at the design size, shrink to a floor, then truncate the last line.
// Returns null only when not even one line fits the box height.
function fitText(
  text: string,
  box: { width: number; height: number },
  sizes: { design: number; min: number },
  tools: { setSize: (size: number) => void; measure: Measure },
): Fitted | null {
  const { width: maxWidth, height: maxHeight } = box;
  const { design: designSize, min: minSizePx } = sizes;
  const { setSize, measure } = tools;
  const floor = Math.min(
    designSize,
    Math.max(minSizePx, Math.floor(designSize * MIN_FONT_RATIO)),
  );
  for (let size = designSize; size >= floor; size--) {
    setSize(size);
    const lineHeight = Math.ceil(size * 1.25);
    const lines = wrapText(text, maxWidth, measure);
    if (lines && lines.length * lineHeight <= maxHeight)
      return { fontSize: size, lineHeight, lines };
  }
  setSize(floor);
  const lineHeight = Math.ceil(floor * 1.25);
  const maxLines = Math.floor(maxHeight / lineHeight);
  if (maxLines < 1) return null;
  const wrapped = wrapText(text, maxWidth, measure);
  // A single glyph wider than the box cannot be wrapped; truncate the raw text.
  const source = wrapped ?? [text.replace(/\s+/g, " ").trim()];
  const kept = source.slice(0, maxLines);
  if (!kept.length) return { fontSize: floor, lineHeight, lines: [] };
  const rest = source.slice(maxLines).join(" ");
  const last = kept[kept.length - 1];
  kept[kept.length - 1] = ellipsize(
    rest ? joinLines(last, rest) : last,
    maxWidth,
    measure,
  );
  return { fontSize: floor, lineHeight, lines: kept };
}

export type RenderOptions = {
  /** Decoded logos by storage path; an element whose logo is absent is skipped. */
  logos?: ReadonlyMap<string, Image>;
  /** Output label size; the design is scaled to fit (contain) and centered. */
  fitTo?: { widthMm: number; heightMm: number };
};

type Placement = { offsetX: number; offsetY: number; scale: number };

function placeDesign(
  design: { widthMm: number; heightMm: number },
  fitTo: RenderOptions["fitTo"],
  dpi: number,
): { width: number; height: number; placement: Placement } {
  const designW = mmToPx(design.widthMm, dpi);
  const designH = mmToPx(design.heightMm, dpi);
  if (!fitTo)
    return {
      width: designW,
      height: designH,
      placement: { offsetX: 0, offsetY: 0, scale: 1 },
    };
  const width = mmToPx(fitTo.widthMm, dpi);
  const height = mmToPx(fitTo.heightMm, dpi);
  const scale = Math.min(width / designW, height / designH);
  return {
    width,
    height,
    placement: {
      offsetX: (width - designW * scale) / 2,
      offsetY: (height - designH * scale) / 2,
      scale,
    },
  };
}

/**
 * Renders one immutable template. "reject" (designer preview) reports text
 * that does not fit so the vendor can fix the box; "fit" (live orders) never
 * fails for text: it shrinks, then truncates with an ellipsis.
 */
export function renderStickerTemplate(
  input: unknown,
  values: StickerValues,
  dpi = 203,
  mode: OverflowMode | (RenderOptions & { overflow?: OverflowMode }) = "reject",
): StickerRenderResult {
  const options = typeof mode === "string" ? {} : mode;
  const overflow =
    (typeof mode === "string" ? mode : mode.overflow) ?? "reject";
  const parsed = stickerTemplateSchema.safeParse(input);
  if (!parsed.success || !Number.isFinite(dpi) || dpi < 72 || dpi > 600)
    return { ok: false, error: "invalid_template" };
  const template: StickerTemplate = parsed.data;
  ensureFonts();
  const { width, height, placement } = placeDesign(
    template,
    options.fitTo,
    dpi,
  );
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "black";
  ctx.textBaseline = "top";
  const issue = drawElements(ctx, template, values, {
    dpi,
    overflow,
    placement,
    logos: options.logos,
  });
  if (issue) return issue;
  const pixels = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const luminance =
      0.299 * pixels.data[i] +
      0.587 * pixels.data[i + 1] +
      0.114 * pixels.data[i + 2];
    const shade = luminance < 128 ? 0 : 255;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return { ok: true, png: canvas.toBuffer("image/png") };
}

type Ctx = ReturnType<ReturnType<typeof createCanvas>["getContext"]>;
type FieldElement = Extract<
  StickerTemplate["elements"][number],
  { kind: "field" | "text" }
>;

// Lays out one field's text; "reject" returns null when it does not fit.
function layoutField(
  ctx: Ctx,
  element: FieldElement,
  text: string,
  opts: { dpi: number; overflow: OverflowMode; scale: number },
): Fitted | null {
  const { dpi, overflow, scale } = opts;
  const box = {
    width: mmToPx(element.widthMm, dpi),
    height: mmToPx(element.heightMm, dpi),
  };
  const measure = (value: string) => ctx.measureText(value).width;
  const design = mmToPx(element.fontSizeMm, dpi);
  const layout = (autoBold: boolean, mode: OverflowMode) => {
    const setSize = (size: number) => {
      const bold =
        element.bold ||
        (autoBold && needsBoldFace({ bold: false, designPx: size, scale }));
      ctx.font = `${size}px "${bold ? BOLD : NORMAL}", "${CJK}"`;
    };
    if (mode === "fit")
      return fitText(
        text,
        box,
        { design, min: mmToPx(MIN_FONT_MM, dpi) },
        { setSize, measure },
      );
    setSize(design);
    const lineHeight = Math.ceil(design * 1.25);
    const lines = wrapText(text, box.width, measure);
    if (!lines || lines.length * lineHeight > box.height) return null;
    return { fontSize: design, lineHeight, lines };
  };
  // The wider bold face must never turn a design that fitted before into a
  // text_overflow, so a box it overflows falls back to the element's own face.
  if (overflow !== "fit") {
    const exact =
      layout(true, "reject") ?? (element.bold ? null : layout(false, "reject"));
    // An order's options come one per line and their number varies, so room for one line is enough and the rest is cut as on a real order.
    const cuttable =
      element.kind === "field" &&
      element.field === "item_options" &&
      text.includes("\n") &&
      box.height >= Math.ceil(design * 1.25);
    if (exact || !cuttable) return exact;
  }
  // Fit mode never returns null for overflow, it truncates, so compare the
  // faces: bold unless only the element's own face keeps the whole text.
  const boldLayout = layout(true, "fit");
  if (element.bold || !boldLayout || !isTruncated(boldLayout, text))
    return boldLayout;
  const ownLayout = layout(false, "fit");
  return ownLayout && !isTruncated(ownLayout, text) ? ownLayout : boldLayout;
}

function isTruncated(fitted: Fitted, text: string): boolean {
  return !text.includes("…") && fitted.lines.some((line) => line.endsWith("…"));
}

type LogoElement = Extract<
  StickerTemplate["elements"][number],
  { kind: "logo" }
>;

function elementText(element: FieldElement, values: StickerValues): string {
  return element.kind === "text" ? element.text : (values[element.field] ?? "");
}

function drawLogo(
  ctx: Ctx,
  element: LogoElement,
  logos: ReadonlyMap<string, Image> | undefined,
  opts: { dpi: number; placement: Placement },
) {
  const { dpi, placement } = opts;
  const { offsetX, offsetY, scale } = placement;
  const image = logos?.get(element.path);
  if (!image) return;
  // Logos are dithered at final pixel size, so they bypass the context scale used for text.
  drawLogoBitmap(ctx, image, {
    x: Math.round(offsetX + scale * mmToPx(element.xMm, dpi)),
    y: Math.round(offsetY + scale * mmToPx(element.yMm, dpi)),
    width: Math.max(1, Math.round(scale * mmToPx(element.widthMm, dpi))),
    height: Math.max(1, Math.round(scale * mmToPx(element.heightMm, dpi))),
  });
}

// No italic face is bundled, so italic is a synthetic shear about the line's
// baseline, which keeps the text on its left/right/centre anchor.
const ITALIC_SKEW = 0.2;

type LineStyle = {
  italic: boolean;
  underline: boolean;
  align: "left" | "center" | "right";
  fontSize: number;
  /** Lowest y the underline may reach, so it never bleeds into the next line or out of the box. */
  limitY: number;
};

// Text is drawn with a "top" baseline, so the real baseline is measured from a
// flat-bottomed glyph; the fallback is a typical ascent share of the em.
function baselineOffset(ctx: Ctx, fontSize: number): number {
  const measured = ctx.measureText("H").actualBoundingBoxDescent;
  return Number.isFinite(measured) && measured > 0 ? measured : fontSize * 0.8;
}

function drawStyledLine(
  ctx: Ctx,
  line: string,
  { x, y }: { x: number; y: number },
  style: LineStyle,
) {
  const { italic, underline, align, fontSize } = style;
  const baseline = y + baselineOffset(ctx, fontSize);
  if (italic) {
    ctx.save();
    ctx.transform(1, 0, -ITALIC_SKEW, 1, ITALIC_SKEW * baseline, 0);
    ctx.fillText(line, x, y);
    ctx.restore();
  } else {
    ctx.fillText(line, x, y);
  }
  if (!underline) return;
  const width = ctx.measureText(line).width;
  // The sheared top leans right by about skew * ascent, so the line extends to cover it.
  const overhang = italic ? ITALIC_SKEW * (baseline - y) : 0;
  let left = x;
  if (align === "center") left = x - width / 2;
  if (align === "right") left = x - width;
  const lineY = Math.min(baseline + fontSize * 0.12, style.limitY);
  ctx.beginPath();
  ctx.moveTo(left, lineY);
  ctx.lineTo(left + width + overhang, lineY);
  ctx.stroke();
}

function drawElements(
  ctx: Ctx,
  template: StickerTemplate,
  values: StickerValues,
  opts: {
    dpi: number;
    overflow: OverflowMode;
    placement: Placement;
    logos?: ReadonlyMap<string, Image>;
  },
): Exclude<StickerRenderResult, { ok: true }> | null {
  const { dpi, overflow, placement, logos } = opts;
  const { scale } = placement;
  // Array order is the z-order, so a later element paints over an earlier one.
  for (const element of template.elements) {
    if (element.hidden) continue;
    if (element.kind === "logo") {
      drawLogo(ctx, element, logos, { dpi, placement });
      continue;
    }
    // The fill block is part of the design, so it is drawn even when the text is empty or does not fit.
    drawFill(ctx, element, { dpi, placement });
    const text = elementText(element, values);
    const fitted = layoutField(ctx, element, text, { dpi, overflow, scale });
    if (!fitted) {
      if (overflow === "fit") continue;
      return { ok: false, error: "text_overflow", elementId: element.id };
    }
    drawTextElement(ctx, element, fitted, { dpi, placement });
  }
  return null;
}

function drawFill(
  ctx: Ctx,
  element: FieldElement,
  opts: { dpi: number; placement: Placement },
) {
  if (fillInk(element.fill) !== "black") return;
  const { dpi, placement } = opts;
  ctx.save();
  ctx.translate(placement.offsetX, placement.offsetY);
  ctx.scale(placement.scale, placement.scale);
  ctx.fillStyle = "black";
  ctx.fillRect(
    mmToPx(element.xMm, dpi),
    mmToPx(element.yMm, dpi),
    mmToPx(element.widthMm, dpi),
    mmToPx(element.heightMm, dpi),
  );
  ctx.restore();
}

function drawTextElement(
  ctx: Ctx,
  element: FieldElement,
  fitted: Fitted,
  opts: { dpi: number; placement: Placement },
) {
  const { dpi, placement } = opts;
  const availableWidth = mmToPx(element.widthMm, dpi);
  ctx.textAlign = element.align;
  let offset = 0;
  if (element.align === "center") offset = availableWidth / 2;
  if (element.align === "right") offset = availableWidth;
  const x = mmToPx(element.xMm, dpi) + offset;
  const y = mmToPx(element.yMm, dpi);
  const boxBottom = y + mmToPx(element.heightMm, dpi);
  ctx.save();
  ctx.translate(placement.offsetX, placement.offsetY);
  ctx.scale(placement.scale, placement.scale);
  ctx.fillStyle = textInk(element.color);
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = Math.max(1, fitted.fontSize / 14);
  fitted.lines.forEach((line, index) => {
    const top = y + index * fitted.lineHeight;
    drawStyledLine(
      ctx,
      line,
      { x, y: top },
      {
        italic: element.italic === true,
        underline: element.underline === true,
        align: element.align,
        fontSize: fitted.fontSize,
        limitY: Math.min(top + fitted.lineHeight, boxBottom) - ctx.lineWidth,
      },
    );
  });
  ctx.restore();
}
