export type DesignerPrinter = {
  model: string;
  connector: string;
  labelWidthMm: number;
  labelHeightMm: number;
  /** Supported sticker widths for this model (printer catalog labelWidthMm). */
  widthRangeMm?: { min: number; max: number };
  /** No recent heartbeat from the printer (printers.last_seen_at). */
  offline?: boolean;
  dpi?: number;
};

type Range = { min: number; max: number };

// Mirrors stickerTemplateSchema so the hint is right when no printer model is known.
const SCHEMA_WIDTH_MM: Range = { min: 20, max: 200 };
const SCHEMA_HEIGHT_MM: Range = { min: 20, max: 500 };

export function sizeBounds(printer?: DesignerPrinter): {
  widthMm: Range;
  heightMm: Range;
} {
  return {
    widthMm: printer?.widthRangeMm ?? SCHEMA_WIDTH_MM,
    heightMm: SCHEMA_HEIGHT_MM,
  };
}

export const outOfRange = (value: number, range: Range) =>
  !Number.isFinite(value) || value < range.min || value > range.max;

const close = (a: number, b: number) => Math.abs(a - b) < 0.05;

/** A Feie printer prints the standard label, so only label printers can mismatch. */
export function printerSizeMismatch(
  printer: DesignerPrinter | undefined,
  widthMm: number,
  heightMm: number,
): boolean {
  if (!printer || printer.connector === "vendor_cloud") return false;
  return !(
    close(printer.labelWidthMm, widthMm) &&
    close(printer.labelHeightMm, heightMm)
  );
}
