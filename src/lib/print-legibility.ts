// Below this printed size the regular Noto face breaks into fragments once the
// 1-bit threshold (luminance < 128) is applied; the bold face stays intact far
// lower. Measured by connected components of "O (black) Normal sugar" (19
// glyphs, so 19 is whole): regular gives 80/66/53/22/20/19 at 14/16/18/22/26/30
// px, bold gives 19 from 16 px. 26 px is the first size where regular has at
// most one break.
export const MIN_REGULAR_PRINT_PX = 26;

/**
 * Whether a field must use the bold face. `designPx` is the font size at the
 * design's own dpi; `scale` is the contain-scale applied when the design is
 * shrunk onto a smaller label, so `designPx * scale` is the size that prints.
 */
export function needsBoldFace(opts: {
  bold: boolean;
  designPx: number;
  scale: number;
}): boolean {
  return opts.bold || opts.designPx * opts.scale < MIN_REGULAR_PRINT_PX;
}
