import { createCanvas } from "@napi-rs/canvas";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rasterizeLayout } from "./label-raster";
import { printable, warnUnprintable } from "./print-fonts";
import { renderStickerTemplate } from "./render-sticker-template";

vi.mock("@napi-rs/canvas", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@napi-rs/canvas")>();
  return { ...actual, createCanvas: vi.fn(actual.createCanvas) };
});

afterEach(() => {
  vi.restoreAllMocks();
});

const template = (text: string) => ({
  version: 1,
  widthMm: 50,
  heightMm: 30,
  marginMm: 0,
  elements: [
    {
      id: "10000000-0000-4000-8000-000000000001",
      kind: "text",
      text,
      xMm: 1,
      yMm: 1,
      widthMm: 48,
      heightMm: 20,
      fontSizeMm: 6,
      bold: false,
      align: "left",
    },
  ],
});

function designed(text: string): Buffer {
  const result = renderStickerTemplate(template(text), {});
  if (!result.ok) throw new Error(result.error);
  return result.png;
}

const label = (text: string, bold: boolean) =>
  rasterizeLayout(
    {
      widthMm: 50,
      heightMm: 30,
      elements: [
        {
          kind: "text",
          text,
          xMm: 25,
          yMm: 15,
          size: "lg",
          bold,
          align: "center",
        },
      ],
    },
    203,
  );

describe("printable", () => {
  it("leaves plain ASCII alone without probing any glyph", () => {
    vi.mocked(createCanvas).mockClear();
    expect(printable("Ada #67 (oat milk)\nx2")).toBe("Ada #67 (oat milk)\nx2");
    expect(createCanvas).not.toHaveBeenCalled();
  });

  // Every code point is probed in both weights, so an unchanged string means
  // the bundled fonts cover all of it.
  it.each([
    ["Latin", "Zoë Nguyễn Łukasz"],
    ["Chinese", "陈明无糖少冰"],
    ["Tamil", "தமிழ்ச்செல்வி குமார்"],
    ["Thai", "สมหญิง ใจดีมาก น้ำแข็ง"],
    ["Arabic", "محمد عبد الرحمن"],
    ["Persian with a zero-width non-joiner", "می\u200Cروم"],
    ["Korean", "김민준 따뜻한"],
    ["emoji", "😀🎉☕🧋❤️"],
  ])("covers %s", (_script, sample) => {
    expect(printable(sample)).toBe(sample);
  });

  it("replaces a character no bundled font has", () => {
    expect(printable("A\u{20BB7}B")).toBe("A?B");
  });

  it("replaces a whole cluster and collapses a run to one mark", () => {
    expect(printable("Sok ខ្មែរ!")).toBe("Sok ?!");
  });

  it("keeps separate runs separate", () => {
    expect(printable("\u{20BB7} \u{20BB7}")).toBe("? ?");
  });

  it.each([
    ["a letter with a combining mark", "q\u0301"],
    ["a flag", "🇸🇬"],
    ["a keycap", "1️⃣"],
    ["a skin-tone emoji", "👍🏽"],
    ["a ZWJ family", "👨\u200D👩\u200D👧\u200D👦"],
  ])("prints %s whole or as one question mark", (_name, cluster) => {
    expect([cluster, "?"]).toContain(printable(cluster));
  });

  it.each(["\uD83D", "\uDE00"])("replaces a lone surrogate (%#)", (lone) => {
    expect(printable(`Ada ${lone}`)).toBe("Ada ?");
  });

  it("reports the missing code points of each replaced grapheme", () => {
    const replaced: number[][] = [];
    printable("Ada \u{20BB7}\u{20BB7}", replaced);
    expect(replaced).toEqual([[0x20bb7], [0x20bb7]]);
  });
});

describe("registerPrintFonts", () => {
  it("throws when a font cannot be loaded", async () => {
    // A fresh module, since a successful registration is remembered.
    vi.resetModules();
    const fonts = await import("./print-fonts");
    const canvas = await import("@napi-rs/canvas");
    vi.spyOn(canvas.GlobalFonts, "registerFromPath").mockReturnValue(null);
    expect(() => fonts.registerPrintFonts()).toThrow(
      "Print font could not be loaded: NotoSans-Regular.ttf",
    );
  });
});

describe("warnUnprintable", () => {
  it("logs the count and code points, never the text", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnUnprintable([[0x20bb7], [0x20bb7]]);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Printed "?" for 2 unprintable character(s): U+20BB7',
    );
  });

  it("stays quiet when nothing was replaced", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    warnUnprintable([]);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("renderers", () => {
  it.each([false, true])(
    "prints the default label's missing characters as ? (bold %s)",
    async (bold) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const missing = await label("\u{20BB7}", bold);
      expect(warn).toHaveBeenCalledOnce();
      expect(missing.equals(await label("?", bold))).toBe(true);
    },
  );

  it("prints a saved design's Tamil text and replaces what is missing", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(designed("தமிழ்").equals(designed("?"))).toBe(false);
    expect(designed("ខ្មែរ").equals(designed("?"))).toBe(true);
  });
});
