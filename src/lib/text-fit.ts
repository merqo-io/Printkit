const MIN_FONT_RATIO = 0.6;

export function splitLongWord(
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

export function wrapText(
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
export function ellipsize(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string {
  const ends = Array.from(
    new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text),
    (part) => part.index + part.segment.length,
  );
  const prefix = (count: number) => text.slice(0, ends[count - 1] ?? 0);
  const fits = (count: number) => measure(`${prefix(count)}…`) <= maxWidth;
  // Gallop, then bisect: the strings measured stay about as long as the line,
  // however long the text is.
  let low = 0;
  let high = ends.length;
  let step = 1;
  while (low < high) {
    const probe = Math.min(high, low + step);
    if (!fits(probe)) {
      high = probe - 1;
      break;
    }
    low = probe;
    step *= 2;
  }
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  const kept = prefix(low).trimEnd();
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
export type Fitted = { fontSize: number; lineHeight: number; lines: string[] };

// Wrap at the design size, shrink to a floor, then truncate the last line.
// Returns null only when not even one line fits the box height.
export function fitText(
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
