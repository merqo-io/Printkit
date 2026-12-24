import path from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";

// Order is the fallback order: Skia picks, per glyph, the first family that has
// it. NotoSans and SC lead so Latin and Chinese never come from a later face.
const FACES = [
  {
    family: "PrintkitSans",
    regular: "NotoSans-Regular.ttf",
    bold: "NotoSans-Bold.ttf",
  },
  { family: "PrintkitSC", regular: "NotoSansSC-Regular.otf" },
  {
    family: "PrintkitTamil",
    regular: "NotoSansTamil-Regular.ttf",
    bold: "NotoSansTamil-Bold.ttf",
  },
  {
    family: "PrintkitThai",
    regular: "NotoSansThai-Regular.ttf",
    bold: "NotoSansThai-Bold.ttf",
  },
  {
    family: "PrintkitArabic",
    regular: "NotoSansArabic-Regular.ttf",
    bold: "NotoSansArabic-Bold.ttf",
  },
  { family: "PrintkitKR", regular: "NotoSansKR-Regular.otf" },
  // Monochrome on purpose: colour emoji turn into blobs on a 1-bit head.
  { family: "PrintkitEmoji", regular: "NotoEmoji.ttf" },
];

const quoted = (families: string[]) =>
  families.map((family) => `"${family}"`).join(", ");
const REGULAR_STACK = quoted(FACES.map((face) => face.family));
const BOLD_STACK = quoted(
  FACES.map((face) => (face.bold ? `${face.family}Bold` : face.family)),
);

let registered = false;

/**
 * Vercel's runtime has no usable system fonts, so the print fonts are bundled
 * and registered explicitly. A face that fails to load would print blank or
 * boxed labels, so it throws instead.
 */
export function registerPrintFonts(): void {
  if (registered) return;
  const dir = path.join(process.cwd(), "src/assets/fonts");
  const register = (file: string, family: string) => {
    if (!GlobalFonts.registerFromPath(path.join(dir, file), family))
      throw new Error(`Print font could not be loaded: ${file}`);
  };
  for (const face of FACES) {
    register(face.regular, face.family);
    if (face.bold) register(face.bold, `${face.family}Bold`);
  }
  registered = true;
}

export function printFont(px: number, bold: boolean): string {
  return `${px}px ${bold ? BOLD_STACK : REGULAR_STACK}`;
}

const PROBE_PX = 40;

function draw(text: string, bold: boolean): Buffer {
  const canvas = createCanvas(PROBE_PX * 5, PROBE_PX * 3);
  const ctx = canvas.getContext("2d");
  ctx.font = printFont(PROBE_PX, bold);
  ctx.textBaseline = "middle";
  // Room on the left for combining marks, which draw behind their origin.
  ctx.fillText(text, PROBE_PX * 2, canvas.height / 2);
  return Buffer.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
}

// Customer names are open-ended input, so the cache must not grow without limit.
const CACHE_LIMIT = 4096;
const cache = new Map<number, boolean>();
let missingGlyphs: { bold: boolean; bitmap: Buffer }[] | null = null;

// No API reports glyph coverage, so a code point counts as missing when it
// draws the same as one that no font has.
function hasGlyph(codePoint: number): boolean {
  const cached = cache.get(codePoint);
  if (cached !== undefined) return cached;
  registerPrintFonts();
  missingGlyphs ??= [false, true].map((bold) => ({
    bold,
    bitmap: draw("\u{10FFFD}", bold),
  }));
  const char = String.fromCodePoint(codePoint);
  const found = missingGlyphs.every(
    ({ bold, bitmap }) => !draw(char, bold).equals(bitmap),
  );
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(codePoint, found);
  return found;
}

// Joiners, variation selectors, tags, spaces and controls have no glyph of
// their own to look for.
const INVISIBLE =
  /\s|\p{Cc}|\u200D|\p{Variation_Selector}|[\u{E0000}-\u{E007F}]/u;
const ASCII = /^[\x00-\x7F]*$/;

// Only an unpaired surrogate reaches here as a code point of its own, and it
// draws as a replacement glyph rather than the box the probe looks for.
const isSurrogate = (codePoint: number) =>
  codePoint >= 0xd800 && codePoint <= 0xdfff;

function missingCodePoints(grapheme: string): number[] {
  if (ASCII.test(grapheme)) return [];
  return Array.from(grapheme)
    .filter((char) => !INVISIBLE.test(char))
    .map((char) => char.codePointAt(0)!)
    .filter((codePoint) => isSurrogate(codePoint) || !hasGlyph(codePoint));
}

/**
 * The text with every character the bundled fonts cannot draw replaced by "?",
 * so nothing prints as an empty box. A whole grapheme is replaced, and a run of
 * them becomes a single "?". `replaced` receives the missing code points of
 * each replaced grapheme.
 */
export function printable(text: string, replaced?: number[][]): string {
  if (ASCII.test(text)) return text;
  let result = "";
  let inRun = false;
  const graphemes = new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  }).segment(text);
  for (const { segment } of graphemes) {
    const missing = missingCodePoints(segment);
    if (!missing.length) result += segment;
    else {
      replaced?.push(missing);
      if (!inRun) result += "?";
    }
    inRun = missing.length > 0;
  }
  return result;
}

/** Logs code points only: the text is often a customer's name. */
export function warnUnprintable(replaced: number[][]): void {
  if (!replaced.length) return;
  const codePoints = [...new Set(replaced.flat())].map(
    (codePoint) => `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`,
  );
  console.warn(
    `Printed "?" for ${replaced.length} unprintable character(s): ${codePoints.join(" ")}`,
  );
}
