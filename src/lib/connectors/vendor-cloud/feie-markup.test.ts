import { describe, it, expect } from "vitest";
import { buildLabelLayout } from "@/lib/label-layout";
import { buildReceipt, type Receipt } from "@/lib/receipt-layout";
import {
  toFeieReceiptMarkup,
  toFeieMarkup,
  FEIE_DOTS_PER_MM,
  FEIE_CONTENT_LIMIT,
  FEIE_MAX_LABEL_CHARS,
} from "./feie-markup";
import type { LabelLayout } from "@/lib/label-layout";

const layout = buildLabelLayout(
  { customer_name: "Ada", order_number: "67" },
  { widthMm: 50, heightMm: 30 },
);

describe("toFeieMarkup", () => {
  it("declares the label size in millimetres", () => {
    expect(toFeieMarkup(layout)).toContain("<SIZE>50,30</SIZE>");
  });

  it("writes text positions in dots", () => {
    const markup = toFeieMarkup({
      widthMm: 50,
      heightMm: 30,
      elements: [
        {
          kind: "text",
          text: "Ada",
          xMm: 10,
          yMm: 5,
          size: "md",
          bold: false,
          align: "left",
        },
      ],
    });

    expect(markup).toContain(`x="${10 * FEIE_DOTS_PER_MM}"`);
    expect(markup).toContain(`y="${5 * FEIE_DOTS_PER_MM}"`);
  });

  it("centres Chinese text on twice the width of Latin text", () => {
    const centred = (text: string) =>
      toFeieMarkup({
        widthMm: 50,
        heightMm: 30,
        elements: [
          {
            kind: "text",
            text,
            xMm: 25,
            yMm: 5,
            size: "sm",
            bold: false,
            align: "center",
          },
        ],
      }).match(/<TEXT x="(\d+)"/)?.[1];

    // x = 200 dots, minus half the width: 2 cells of 12 dots, or 4.
    expect(centred("AB")).toBe("188");
    expect(centred("陈明")).toBe("176");
  });

  it("magnifies the order number more than the name", () => {
    const markup = toFeieMarkup(layout);
    const order = markup.match(/<TEXT[^>]*>#67<\/TEXT>/)?.[0] ?? "";
    const name = markup.match(/<TEXT[^>]*>Ada<\/TEXT>/)?.[0] ?? "";

    expect(order).toContain('w="4"');
    expect(name).toContain('w="2"');
  });

  it("renders a QR element as a QR tag", () => {
    const withQr: LabelLayout = {
      widthMm: 50,
      heightMm: 30,
      elements: [
        {
          kind: "qr",
          value: "https://merqo.io/o/abc",
          xMm: 5,
          yMm: 5,
          sizeMm: 10,
        },
      ],
    };

    expect(toFeieMarkup(withQr)).toContain(
      '<QR x="40" y="40" e="L" w="5">https://merqo.io/o/abc</QR>',
    );
  });

  it("escapes characters that would break the markup", () => {
    const markup = toFeieMarkup({
      widthMm: 50,
      heightMm: 30,
      elements: [
        {
          kind: "text",
          text: 'A<b>&"x"',
          xMm: 1,
          yMm: 1,
          size: "sm",
          bold: false,
          align: "left",
        },
      ],
    });

    expect(markup).toContain("A&lt;b&gt;&amp;&quot;x&quot;");
    expect(markup).not.toContain("<b>");
  });

  it("keeps a Chinese name intact", () => {
    const markup = toFeieMarkup(
      buildLabelLayout(
        { customer_name: "陈明", order_number: "7" },
        { widthMm: 50, heightMm: 30 },
      ),
    );
    expect(markup).toContain("陈明");
  });

  it("cuts an over-long name, item and options at 22 characters", () => {
    const markup = toFeieMarkup(
      buildLabelLayout(
        {
          _printkit_label_batch: "v1",
          order_number: "7",
          customer_name: "n".repeat(40),
          item_name: "i".repeat(40),
          item_options: "o".repeat(40),
          label_index: "1",
          label_total: "2",
        },
        { widthMm: 50, heightMm: 30 },
      ),
    );
    const line = (x: number, y: number, w: number, text: string) =>
      `<TEXT x="${x}" y="${y}" font="12" w="${w}" h="${w}" r="0">${text}</TEXT>`;

    expect(markup).toBe(
      "<SIZE>50,30</SIZE><GAP>2,0</GAP><DIRECTION>1</DIRECTION>" +
        line(348, 16, 1, "1/2") +
        line(16, 44, 1, `${"i".repeat(21)}…`) +
        line(16, 72, 1, `${"o".repeat(21)}…`) +
        line(16, 124, 3, "#7") +
        line(16, 200, 1, `${"n".repeat(21)}…`),
    );
  });

  it.each([
    ["an emoji", "😀"],
    ["a skin-tone emoji", "👍🏽"],
    ["a flag", "🇸🇬"],
    ["a Tamil cluster", "நி"],
  ])("drops %s that does not fit whole before the cut", (_name, cluster) => {
    const lead = "a".repeat(FEIE_MAX_LABEL_CHARS - 2);
    const markup = toFeieMarkup(
      buildLabelLayout(
        { customer_name: `${lead}${cluster}tail`, order_number: "1" },
        { widthMm: 50, heightMm: 30 },
      ),
    );
    expect(markup).toContain(`>${lead}…</TEXT>`);
  });

  it("keeps a grapheme that ends exactly at the cut", () => {
    const kept = `${"a".repeat(FEIE_MAX_LABEL_CHARS - 3)}😀`;
    const markup = toFeieMarkup(
      buildLabelLayout(
        { customer_name: `${kept}tail`, order_number: "1" },
        { widthMm: 50, heightMm: 30 },
      ),
    );
    expect(markup).toContain(`>${kept}…</TEXT>`);
  });

  it("drops whole elements rather than exceeding the content limit", () => {
    const many: LabelLayout = {
      widthMm: 50,
      heightMm: 30,
      elements: Array.from({ length: 400 }, (_, index) => ({
        kind: "text" as const,
        text: `line ${index} ${"x".repeat(40)}`,
        xMm: 1,
        yMm: index,
        size: "sm" as const,
        bold: false,
        align: "left" as const,
      })),
    };

    const markup = toFeieMarkup(many);

    expect(Buffer.byteLength(markup, "utf8")).toBeLessThanOrEqual(
      FEIE_CONTENT_LIMIT,
    );
    expect(markup.endsWith("</TEXT>")).toBe(true);
  });
});

const receiptPayload = {
  _printkit_receipt: "v1" as const,
  order_number: "42",
  customer_name: "Ada",
  vendor_name: "Ah Seng",
  items: [
    { name: "Chicken rice", qty: 2, price: 4, options: "No <cucumber>" },
    { name: "鸡饭", qty: 1, price: 3.5 },
  ],
  total: 7.5,
  paid: true,
};

function onlyPart(receipt: Receipt): string {
  const parts = toFeieReceiptMarkup(receipt);
  expect(parts).toHaveLength(1);
  return parts?.[0] ?? "";
}

describe("toFeieReceiptMarkup", () => {
  it("renders the customer copy with tags and a right-aligned price", () => {
    const markup = onlyPart(
      buildReceipt(receiptPayload, { variant: "customer", paperWidthMm: 58 }),
    );
    expect(markup).toContain("<CB>Ah Seng</CB><BR>");
    expect(markup).toContain("<CB>#42</CB><BR>");
    expect(markup).toContain(`2 x Chicken rice${" ".repeat(12)}4.00<BR>`);
    expect(markup).toContain("<BOLD>Paid</BOLD><BR>");
    expect(markup).toContain("No &lt;cucumber&gt;");
    expect(markup).toContain("-".repeat(32));
    expect(markup.endsWith("<CUT>")).toBe(true);
  });

  it("uses the wider column count on 80mm paper", () => {
    const markup = onlyPart(
      buildReceipt(receiptPayload, { variant: "customer", paperWidthMm: 80 }),
    );
    expect(markup).toContain("-".repeat(48));
    expect(markup).not.toContain("-".repeat(49));
  });

  it("renders the kitchen copy in double size without prices", () => {
    const markup = onlyPart(
      buildReceipt(receiptPayload, { variant: "kitchen", paperWidthMm: 58 }),
    );
    expect(markup).toContain("<CB>KITCHEN</CB><BR>");
    expect(markup).toContain("<B>2 x Chicken rice</B><BR>");
    expect(markup).not.toContain("4.00");
  });

  it("right-aligns text and emits qr and feed blocks", () => {
    const receipt: Receipt = {
      paperWidthMm: 58,
      variant: "customer",
      blocks: [
        {
          kind: "text",
          text: "ab",
          align: "right",
          size: "normal",
          bold: true,
          indent: 0,
        },
        { kind: "qr", value: "https://x.test" },
        { kind: "feed", lines: 1 },
        { kind: "cut" },
      ],
    };
    expect(onlyPart(receipt)).toBe(
      `<BOLD>${" ".repeat(30)}ab</BOLD><BR><QR>https://x.test</QR><BR><CUT>`,
    );
  });

  it("pads huge right-aligned text to the double-size width", () => {
    const receipt: Receipt = {
      paperWidthMm: 58,
      variant: "customer",
      blocks: [
        {
          kind: "text",
          text: "ab",
          align: "right",
          size: "huge",
          bold: true,
          indent: 0,
        },
        { kind: "cut" },
      ],
    };
    expect(onlyPart(receipt)).toBe(`<B>${" ".repeat(14)}ab</B><BR><CUT>`);
  });

  const longOrder = (count: number) => ({
    ...receiptPayload,
    items: Array.from({ length: count }, (_, i) => ({
      name: `Item${i} 招牌烧鸡饭套餐加卤蛋和青菜豆腐汤`,
      qty: 1,
      price: 5,
    })),
    total: 500,
    notes: "Leave at the counter",
  });
  const split = (count: number) =>
    toFeieReceiptMarkup(
      buildReceipt(longOrder(count), {
        variant: "customer",
        paperWidthMm: 58,
      }),
    );
  const bytes = (text: string) => Buffer.byteLength(text, "utf8");

  it("splits a long receipt into numbered parts without losing a line", () => {
    const parts = split(100) ?? [];

    expect(parts.length).toBeGreaterThan(1);
    expect(parts.length).toBeLessThanOrEqual(5);
    parts.forEach((part, i) => {
      expect(bytes(part)).toBeLessThanOrEqual(4800);
      expect(part.startsWith(`(${i + 1}/${parts.length})<BR>`)).toBe(true);
      expect(part.endsWith("<BR>")).toBe(i < parts.length - 1);
    });
    const ticket = parts.join("");
    for (let i = 0; i < 100; i++) expect(ticket).toContain(`x Item${i} `);
    expect(ticket).toContain("Total");
    expect(ticket).toContain("500.00");
    expect(ticket).toContain("Note: Leave at the counter");
    expect(ticket.split("<CUT>")).toHaveLength(2);
    expect(ticket.endsWith("<CUT>")).toBe(true);
  });

  it("refuses a receipt that needs more than 5 parts", () => {
    expect(split(400)).toBeNull();
  });

  it("refuses a single line that no part can hold", () => {
    expect(
      toFeieReceiptMarkup({
        paperWidthMm: 58,
        variant: "customer",
        blocks: [
          { kind: "qr", value: "x".repeat(5000) },
          { kind: "feed", lines: 3 },
          { kind: "cut" },
        ],
      }),
    ).toBeNull();
  });
});

describe("toFeieReceiptMarkup wrapping", () => {
  const payload = {
    _printkit_receipt: "v1" as const,
    order_number: "42",
    items: [
      {
        name: "Extra long roasted chicken rice set with egg",
        qty: 1,
        price: 9,
        options: "No cucumber, more chilli, sauce on the side please",
      },
      {
        name: "招牌烧鸡饭套餐加卤蛋和青菜豆腐汤大份不要辣椒",
        qty: 2,
        price: 12,
      },
    ],
  };

  it("wraps Latin and CJK to the character grid", () => {
    const markup = onlyPart(
      buildReceipt(payload, { variant: "customer", paperWidthMm: 58 }),
    );
    expect(markup).toContain(
      [
        `1 x Extra long roasted${" ".repeat(6)}9.00`,
        "  chicken rice set with egg",
        "    No cucumber, more chilli,",
        "    sauce on the side please",
        "",
      ].join("<BR>"),
    );
    expect(markup).toContain(`<BR>  招牌烧鸡饭套餐加卤蛋和青菜`);
  });
});
