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
 * Nominal height in mm of each size, matching Feie's built-in font. Markup
 * drivers print at the positions given here; raster drivers stack and size
 * the blocks themselves.
 */
const NOMINAL_HEIGHT_MM = { sm: 3, md: 6, lg: 9, xl: 12 };

const ORDER_SIZES = ["xl", "lg", "md", "sm"] as const;

/**
 * Nominal places of the order number and name: against the bottom margin, the
 * order number taking the largest size that clears what is above it. A label
 * too short for that pushes both down instead of printing over the options.
 */
function bottomPositions(
  heightMm: number,
  has: { item: boolean; queue: boolean },
) {
  const nameSize: "sm" | "md" = has.item ? "sm" : "md";
  const anchored = heightMm - LABEL_MARGIN_MM - NOMINAL_HEIGHT_MM[nameSize];
  // The queue row ends 3 mm below the margin and the options line 10 mm.
  let above = has.queue ? 3.5 : 0;
  if (has.item) above = 10.5;
  const top = LABEL_MARGIN_MM + above;
  const wanted = ORDER_SIZES.slice(has.item ? 1 : 0);
  const orderSize =
    wanted.find((size) => top + NOMINAL_HEIGHT_MM[size] <= anchored - 0.5) ??
    "sm";
  const orderY = Math.max(top, anchored - NOMINAL_HEIGHT_MM[orderSize] - 0.5);
  const nameY = Math.max(anchored, orderY + NOMINAL_HEIGHT_MM[orderSize] + 0.5);
  return { orderSize, orderY, nameSize, nameY };
}

/**
 * Device-independent label content. Every connector renders this same
 * layout: raster drivers through rasterizeLayout, markup drivers by
 * translating it into their own tags. Positions are in millimetres from the
 * label's top-left, so one layout suits printers of different dpi. Text is
 * carried whole, since only a driver knows how wide its glyphs print.
 *
 * It is a left-aligned cup-sticker layout: a queue and unit position row with
 * the item and options under it at the top, and the order number with the
 * customer name under it at the bottom.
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
    style: { bold?: boolean; right?: boolean; maxLines?: number } = {},
  ): LabelElement => ({
    kind: "text",
    block,
    text,
    xMm: style.right ? size.widthMm - LABEL_MARGIN_MM : LABEL_MARGIN_MM,
    yMm: at.y,
    size: at.size,
    bold: style.bold ?? false,
    align: style.right ? "right" : "left",
    widthMm: size.widthMm - LABEL_MARGIN_MM * 2,
    maxLines: style.maxLines,
  });

  const { orderSize, orderY, nameSize, nameY } = bottomPositions(
    size.heightMm,
    { item: !!item, queue: !!queue },
  );
  const row = { y: LABEL_MARGIN_MM, size: "sm" } as const;

  return {
    widthMm: size.widthMm,
    heightMm: size.heightMm,
    elements: [
      ...(queue
        ? [line("queue", `Queue #${queue}`, row, { maxLines: 1 })]
        : []),
      ...(item && index && total
        ? [
            line("index", `${index}/${total}`, row, {
              right: true,
              maxLines: 1,
            }),
          ]
        : []),
      ...(item
        ? [
            line(
              "item",
              item,
              { y: LABEL_MARGIN_MM + 3.5, size: "sm" },
              { bold: true, maxLines: 2 },
            ),
            line("options", options, { y: LABEL_MARGIN_MM + 7, size: "sm" }),
          ]
        : []),
      line(
        "order",
        `#${orderNumber}`,
        { y: orderY, size: orderSize },
        { bold: true, maxLines: 1 },
      ),
      line(
        "name",
        name,
        { y: nameY, size: nameSize },
        { bold: true, maxLines: 2 },
      ),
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
