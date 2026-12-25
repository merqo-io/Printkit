import { payloadField, payloadPositiveInt } from "@/lib/print-job-payload";
import type { Json } from "@/lib/types";

/** Clear space kept on every side of the default label. */
export const LABEL_MARGIN_MM = 2;

/** Role of a default-label text, which lets the raster driver stack and fit it. */
export type LabelBlock =
  "order" | "queue" | "name" | "item" | "options" | "index";

export type LabelElement =
  | {
      kind: "text";
      text: string;
      xMm: number;
      yMm: number;
      size: "sm" | "md" | "lg" | "xl";
      bold: boolean;
      align: "left" | "center" | "right";
      /** Unmarked texts are drawn exactly at their position and size. */
      block?: LabelBlock;
      widthMm?: number;
      /** Absent means as many lines as the label has room for. */
      maxLines?: number;
    }
  | { kind: "qr"; value: string; xMm: number; yMm: number; sizeMm: number };

export type LabelLayout = {
  widthMm: number;
  heightMm: number;
  elements: LabelElement[];
};

/**
 * Device-independent label content. Every connector renders this same
 * layout: raster drivers through rasterizeLayout, markup drivers by
 * translating it into their own tags. Positions are in millimetres from the
 * label's top-left, so one layout suits printers of different dpi. Text is
 * carried whole, since only a driver knows how wide its glyphs print.
 */
export function buildLabelLayout(
  payload: Json,
  size: { widthMm: number; heightMm: number },
): LabelLayout {
  const name = payloadField(payload, "customer_name", "").trim() || "Customer";
  const orderNumber = payloadField(payload, "order_number", "").trim() || "?";
  const item =
    payloadField(payload, "_printkit_label_batch", "") === "v1"
      ? payloadField(payload, "item_name", "").trim()
      : "";
  const options = payloadField(payload, "item_options", "").trim();
  const index = payloadField(payload, "label_index", "");
  const total = payloadField(payload, "label_total", "");
  const queue = payloadPositiveInt(payload, "queue_position");

  const line = (
    block: LabelBlock,
    text: string,
    at: { y: number; size: "sm" | "md" | "lg" | "xl" },
    style: { bold?: boolean; maxLines?: number } = {},
  ): LabelElement => ({
    kind: "text",
    block,
    text,
    xMm: size.widthMm / 2,
    yMm: size.heightMm * at.y,
    size: at.size,
    bold: style.bold ?? false,
    align: "center",
    widthMm: size.widthMm - LABEL_MARGIN_MM * 2,
    maxLines: style.maxLines,
  });

  return {
    widthMm: size.widthMm,
    heightMm: size.heightMm,
    elements: [
      line(
        "order",
        `#${orderNumber}`,
        { y: item ? 0.14 : 0.42, size: item ? "lg" : "xl" },
        { bold: true, maxLines: 1 },
      ),
      line(
        "name",
        name,
        { y: item ? 0.46 : 0.75, size: item ? "sm" : "md" },
        { maxLines: 2 },
      ),
      ...(queue
        ? [
            line(
              "queue",
              `Queue #${queue}`,
              { y: item ? 0.31 : 0.63, size: "sm" },
              { maxLines: 1 },
            ),
          ]
        : []),
      ...(item
        ? [
            line(
              "item",
              item,
              { y: 0.6, size: "sm" },
              { bold: true, maxLines: 2 },
            ),
            line("options", options, { y: 0.74, size: "sm" }),
            line(
              "index",
              `${index}/${total}`,
              { y: 0.89, size: "sm" },
              { maxLines: 1 },
            ),
          ]
        : []),
    ],
  };
}

/** Digital and physical calibration sample; 40 mm across the roll. */
export function buildB1CalibrationLabel(): LabelLayout {
  return {
    widthMm: 40,
    heightMm: 60,
    elements: [
      {
        kind: "text",
        text: `#${"001"}`,
        xMm: 3,
        yMm: 7,
        size: "md",
        bold: true,
        align: "left",
      },
      {
        kind: "text",
        text: "1 / 3",
        xMm: 37,
        yMm: 7,
        size: "sm",
        bold: false,
        align: "right",
      },
      {
        kind: "text",
        text: "KOPI",
        xMm: 3,
        yMm: 20,
        size: "md",
        bold: true,
        align: "left",
      },
      {
        kind: "text",
        text: "O (black)",
        xMm: 3,
        yMm: 29,
        size: "sm",
        bold: false,
        align: "left",
      },
      {
        kind: "text",
        text: "Hot",
        xMm: 3,
        yMm: 36,
        size: "sm",
        bold: false,
        align: "left",
      },
      {
        kind: "text",
        text: "Normal sugar",
        xMm: 3,
        yMm: 43,
        size: "sm",
        bold: false,
        align: "left",
      },
      {
        kind: "text",
        text: "SAMPLE ONLY",
        xMm: 3,
        yMm: 54,
        size: "sm",
        bold: true,
        align: "left",
      },
    ],
  };
}
