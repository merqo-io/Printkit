import { describe, expect, it } from "vitest";
import { ellipsize, fitText, joinLines, wrapText } from "./text-fit";

// One unit per grapheme, so widths are character counts.
const measure = (text: string) =>
  [...new Intl.Segmenter().segment(text)].length;

describe("wrapText", () => {
  it("wraps at spaces and splits a word that is too long", () => {
    expect(wrapText("oat milk extraordinary", 8, measure)).toEqual([
      "oat milk",
      "extraord",
      "inary",
    ]);
  });
});

describe("ellipsize", () => {
  it("drops whole graphemes", () => {
    expect(ellipsize("ab\u{1F1F8}\u{1F1EC}cd", 4, measure)).toBe(
      "ab\u{1F1F8}\u{1F1EC}\u2026",
    );
  });
});

describe("ellipsize on long text", () => {
  it("cuts where dropping one grapheme at a time would, with little work", () => {
    const text = "ab 😀 cd ".repeat(100);
    for (const width of [0, 1, 4, 9, 40, 5000]) {
      let measured = 0;
      const counting = (value: string) => {
        measured += value.length;
        return measure(value);
      };
      const all = Array.from(
        new Intl.Segmenter().segment(text),
        (p) => p.segment,
      );
      while (all.length && measure(`${all.join("")}…`) > width) all.pop();
      const kept = all.join("").trimEnd();
      const expected = width === 0 ? "" : `${kept}…`;

      expect(ellipsize(text, width, counting)).toBe(expected);
      if (width < 100) expect(measured).toBeLessThan(1000);
    }
  });
});

describe("fitText", () => {
  it("returns null when not even one line fits", () => {
    const fitted = fitText(
      "Ada",
      { width: 10, height: 4 },
      { design: 20, min: 10 },
      { setSize: () => {}, measure },
    );
    expect(fitted).toBeNull();
  });
});

describe("joinLines", () => {
  it("adds no space between CJK lines", () => {
    expect(joinLines("无糖少冰", "燕麦奶")).toBe("无糖少冰燕麦奶");
  });
  it("keeps a space between Latin lines", () => {
    expect(joinLines("oat milk", "extra hot")).toBe("oat milk extra hot");
  });
});
