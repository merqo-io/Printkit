import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import type { LabelLayout } from "@/lib/label-layout";
import { mmToPx } from "@/lib/mm";
import {
  printable,
  printFont,
  registerPrintFonts,
  warnUnprintable,
} from "@/lib/print-fonts";

const SIZE_SCALE: Record<"sm" | "md" | "lg" | "xl", number> = {
  sm: 0.08,
  md: 0.12,
  lg: 0.18,
  xl: 0.3,
};

export { mmToPx };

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
    if (element.kind !== "text") continue;
    const fontPx = Math.round(height * SIZE_SCALE[element.size]);
    ctx.font = printFont(fontPx, element.bold);
    const text = printable(element.text, replaced);
    ctx.textAlign = element.align;
    ctx.fillText(text, mmToPx(element.xMm, dpi), mmToPx(element.yMm, dpi));
  }

  warnUnprintable(replaced);
  binarize(ctx, width, height);

  return canvas.toBuffer("image/png");
}
