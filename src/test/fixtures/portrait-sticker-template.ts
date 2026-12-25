import type { StickerTemplate } from "@/lib/sticker-template";

/**
 * A fixed 40 x 60 mm design for editor tests, so their millimetre
 * expectations do not move when the default design is restyled.
 */
export const portraitStickerTemplate: StickerTemplate = {
  version: 1,
  widthMm: 40,
  heightMm: 60,
  marginMm: 2,
  elements: [
    {
      id: "10000000-0000-4000-8000-000000000001",
      kind: "field",
      field: "order_number",
      xMm: 3,
      yMm: 3,
      widthMm: 24,
      heightMm: 8,
      fontSizeMm: 6,
      bold: true,
      align: "left",
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      kind: "field",
      field: "unit_position",
      xMm: 28,
      yMm: 3,
      widthMm: 9,
      heightMm: 8,
      fontSizeMm: 3,
      bold: false,
      align: "right",
    },
    {
      id: "10000000-0000-4000-8000-000000000003",
      kind: "field",
      field: "item_name",
      xMm: 3,
      yMm: 15,
      widthMm: 34,
      heightMm: 9,
      fontSizeMm: 5,
      bold: true,
      align: "left",
    },
    {
      id: "10000000-0000-4000-8000-000000000004",
      kind: "field",
      field: "item_options",
      xMm: 3,
      yMm: 26,
      widthMm: 34,
      heightMm: 23,
      fontSizeMm: 3,
      bold: false,
      align: "left",
    },
    {
      id: "10000000-0000-4000-8000-000000000005",
      kind: "field",
      field: "customer_name",
      xMm: 3,
      yMm: 51,
      widthMm: 34,
      heightMm: 6,
      fontSizeMm: 3,
      bold: false,
      align: "left",
    },
  ],
};
