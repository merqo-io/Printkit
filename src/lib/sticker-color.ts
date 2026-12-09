/* eslint-disable no-restricted-syntax -- these are user-picked print colours, stored as data, not theme colours */
// Text colour and fill accept any #rrggbb, but every supported printer prints
// 1-bit black on white, so each colour is reduced to ink or no ink here.
// Templates saved before the picker stored "black" / "white" / "none"; those
// keep their old meaning.

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

// Below this Rec. 709 luma (0-255) a colour is dark enough to print as ink.
const DARK_LUMA_BELOW = 140;

export const BLACK_HEX = "#000000";
export const WHITE_HEX = "#ffffff";

function luma(hex: string): number {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** True when the colour would print as black ink on a mono head. */
export function isDarkColor(hex: string): boolean {
  return HEX_COLOR_PATTERN.test(hex) && luma(hex) < DARK_LUMA_BELOW;
}

/** Text ink: dark colours print black, light ones white (knocked out of a fill). */
export function textInk(color: string | undefined): "black" | "white" {
  if (color === undefined || color === "black") return "black";
  if (color === "white") return "white";
  return HEX_COLOR_PATTERN.test(color) && !isDarkColor(color)
    ? "white"
    : "black";
}

/** Fill block: dark colours print a black block, light ones print nothing. */
export function fillInk(fill: string | undefined): "none" | "black" {
  if (fill === undefined || fill === "none") return "none";
  if (fill === "black") return "black";
  return isDarkColor(fill) ? "black" : "none";
}

/** Colour value for a control: legacy names become their hex equivalent. */
export function toHex(value: string | undefined, fallback: string): string {
  if (value === "black") return BLACK_HEX;
  if (value === "white") return WHITE_HEX;
  if (value === "none" || value === undefined) return fallback;
  return value.toLowerCase();
}
