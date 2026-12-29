import { HEX_COLOR_PATTERN } from "@/lib/sticker-color";
import { z } from "zod";

const fieldSchema = z.enum([
  "order_number",
  "customer_name",
  "item_name",
  "item_options",
  "unit_position",
  "queue_position",
  "booth_name",
]);

const boxSchema = z.object({
  id: z.uuid(),
  xMm: z.number().finite().min(0).max(200),
  yMm: z.number().finite().min(0).max(500),
  widthMm: z.number().finite().min(2).max(200),
  heightMm: z.number().finite().min(2).max(500),
  // Both optional so templates saved before layers existed still parse; missing means false.
  hidden: z.boolean().optional(),
  // Editor-only: has no effect on rendering.
  locked: z.boolean().optional(),
});

const hexColorSchema = z.string().regex(HEX_COLOR_PATTERN);

// Below 1.5 mm (about 12 dots at 203 dpi) text may print unclearly, but it is allowed.
export const MIN_FONT_MM = 1;

const textStyleSchema = boxSchema.extend({
  fontSizeMm: z.number().finite().min(MIN_FONT_MM).max(30),
  bold: z.boolean(),
  // Optional so templates saved before these existed still parse; missing means
  // not italic, not underlined, black text, no fill.
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  // Any hex is stored as picked; the renderer reduces it to 1 bit (sticker-color.ts),
  // so a grey would otherwise print as either nothing or a solid block.
  color: z.union([z.enum(["black", "white"]), hexColorSchema]).optional(),
  fill: z.union([z.enum(["none", "black"]), hexColorSchema]).optional(),
  align: z.enum(["left", "center", "right"]),
});

const textElementSchema = textStyleSchema.extend({
  kind: z.literal("field"),
  field: fieldSchema,
});

export const CUSTOM_TEXT_MAX_LENGTH = 80;

// Vendor-typed fixed text. Single line of content (it may still wrap inside its box), so control characters, newlines included, are rejected.
const customTextElementSchema = textStyleSchema.extend({
  kind: z.literal("text"),
  text: z
    .string()
    .trim()
    .min(1)
    .max(CUSTOM_TEXT_MAX_LENGTH)
    .refine((value) => !/\p{Cc}/u.test(value), "No control characters"),
});

const uuidPart = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

// A storage key inside the private logo bucket, never a URL, so a design cannot point at external content.
export const logoPathSchema = z
  .string()
  .regex(new RegExp(`^${uuidPart}/${uuidPart}/${uuidPart}\\.(png|jpg)$`));

const logoElementSchema = boxSchema.extend({
  kind: z.literal("logo"),
  path: logoPathSchema,
});

const MAX_LOGOS = 4;
export const MAX_CUSTOM_TEXTS = 5;

export const stickerTemplateSchema = z
  .object({
    version: z.literal(1),
    widthMm: z.number().finite().min(20).max(200),
    heightMm: z.number().finite().min(20).max(500),
    marginMm: z.number().finite().min(0).max(20),
    // Array order is the z-order: later elements are drawn on top.
    elements: z
      .array(
        z.discriminatedUnion("kind", [
          textElementSchema,
          customTextElementSchema,
          logoElementSchema,
        ]),
      )
      .min(1)
      .max(30),
  })
  .superRefine((template, ctx) => {
    // Each logo is decoded into memory at render time, so the count is bounded.
    if (template.elements.filter((e) => e.kind === "logo").length > MAX_LOGOS) {
      ctx.addIssue({
        code: "custom",
        message: `At most ${MAX_LOGOS} logos per sticker`,
        path: ["elements"],
      });
    }
    if (
      template.elements.filter((e) => e.kind === "text").length >
      MAX_CUSTOM_TEXTS
    ) {
      ctx.addIssue({
        code: "custom",
        message: `At most ${MAX_CUSTOM_TEXTS} custom text lines per sticker`,
        path: ["elements"],
      });
    }
    if (
      template.marginMm * 2 >=
      Math.min(template.widthMm, template.heightMm)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Margins leave no printable area",
        path: ["marginMm"],
      });
    }
    const ids = new Set<string>();
    template.elements.forEach((element, index) => {
      if (ids.has(element.id))
        ctx.addIssue({
          code: "custom",
          message: "Element IDs must be unique",
          path: ["elements", index, "id"],
        });
      ids.add(element.id);
      if (
        element.xMm < template.marginMm ||
        element.yMm < template.marginMm ||
        element.xMm + element.widthMm > template.widthMm - template.marginMm ||
        element.yMm + element.heightMm > template.heightMm - template.marginMm
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Element extends outside printable margins",
          path: ["elements", index],
        });
      }
    });
  });

export type StickerTemplate = z.infer<typeof stickerTemplateSchema>;

// The default label's cup-sticker layout: the queue, unit position and drink at
// the top, the order number and the customer name at the bottom. Boxes are
// taller than their line so rounding at another size cannot overflow them.
export const defaultStickerTemplate: StickerTemplate = {
  version: 1,
  widthMm: 40,
  heightMm: 60,
  marginMm: 2,
  elements: [
    {
      id: "10000000-0000-4000-8000-000000000001",
      kind: "field",
      field: "order_number",
      xMm: 2,
      yMm: 40,
      widthMm: 35,
      heightMm: 13,
      fontSizeMm: 9.5,
      bold: true,
      align: "left",
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      kind: "field",
      field: "unit_position",
      xMm: 26,
      yMm: 2,
      widthMm: 11,
      heightMm: 6,
      fontSizeMm: 3.5,
      bold: false,
      align: "right",
    },
    {
      id: "10000000-0000-4000-8000-000000000003",
      kind: "field",
      field: "item_name",
      xMm: 2,
      yMm: 8,
      widthMm: 35,
      heightMm: 13.5,
      fontSizeMm: 5.2,
      bold: true,
      align: "left",
    },
    {
      id: "10000000-0000-4000-8000-000000000004",
      kind: "field",
      field: "item_options",
      xMm: 2,
      yMm: 21.5,
      widthMm: 35,
      heightMm: 14,
      fontSizeMm: 3.6,
      bold: false,
      align: "left",
    },
    {
      id: "10000000-0000-4000-8000-000000000005",
      kind: "field",
      field: "customer_name",
      xMm: 2,
      yMm: 53,
      widthMm: 35,
      heightMm: 5,
      fontSizeMm: 3.6,
      bold: true,
      align: "left",
    },
    {
      id: "10000000-0000-4000-8000-000000000006",
      kind: "field",
      field: "queue_position",
      xMm: 2,
      yMm: 2,
      widthMm: 23.5,
      heightMm: 6,
      fontSizeMm: 3.5,
      bold: false,
      align: "left",
    },
  ],
};

// The same arrangement laid out for the 50x30 mm label every catalog printer
// ships with: fitting the portrait default down to it would leave most fields
// near the legibility floor.
export const landscape50x30StickerTemplate: StickerTemplate = {
  version: 1,
  widthMm: 50,
  heightMm: 30,
  marginMm: 2,
  elements: [
    {
      id: "20000000-0000-4000-8000-000000000001",
      kind: "field",
      field: "order_number",
      xMm: 2,
      yMm: 17.4,
      widthMm: 46,
      heightMm: 7.1,
      fontSizeMm: 5.6,
      bold: true,
      align: "left",
    },
    {
      id: "20000000-0000-4000-8000-000000000002",
      kind: "field",
      field: "unit_position",
      xMm: 33,
      yMm: 2,
      widthMm: 15,
      heightMm: 3.5,
      fontSizeMm: 2.75,
      bold: false,
      align: "right",
    },
    {
      id: "20000000-0000-4000-8000-000000000003",
      kind: "field",
      field: "item_name",
      xMm: 2,
      yMm: 5.5,
      widthMm: 46,
      heightMm: 4.9,
      fontSizeMm: 3.9,
      bold: true,
      align: "left",
    },
    {
      id: "20000000-0000-4000-8000-000000000004",
      kind: "field",
      field: "item_options",
      xMm: 2,
      yMm: 10.4,
      widthMm: 46,
      heightMm: 7,
      fontSizeMm: 2.75,
      bold: false,
      align: "left",
    },
    {
      id: "20000000-0000-4000-8000-000000000005",
      kind: "field",
      field: "customer_name",
      xMm: 2,
      yMm: 24.5,
      widthMm: 46,
      heightMm: 3.5,
      fontSizeMm: 2.75,
      bold: true,
      align: "left",
    },
    {
      id: "20000000-0000-4000-8000-000000000006",
      kind: "field",
      field: "queue_position",
      xMm: 2,
      yMm: 2,
      widthMm: 30,
      heightMm: 3.5,
      fontSizeMm: 2.75,
      bold: false,
      align: "left",
    },
  ],
};
