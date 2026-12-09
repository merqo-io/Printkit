import { describe, expect, it } from "vitest";
import { fillInk, isDarkColor, textInk, toHex } from "./sticker-color";

describe("sticker colour rule", () => {
  it("treats dark hex colours as ink and light ones as paper", () => {
    expect(isDarkColor("#000000")).toBe(true);
    expect(isDarkColor("#1a73e8")).toBe(true);
    expect(isDarkColor("#d93025")).toBe(true);
    expect(isDarkColor("#ffffff")).toBe(false);
    expect(isDarkColor("#fbbc04")).toBe(false);
    expect(isDarkColor("#9a9a9a")).toBe(false);
    expect(isDarkColor("nope")).toBe(false);
  });

  it("maps text colour to black or white, keeping legacy names", () => {
    expect(textInk(undefined)).toBe("black");
    expect(textInk("not-a-colour" as never)).toBe("black");
    expect(fillInk("not-a-colour" as never)).toBe("none");
    expect(textInk("black")).toBe("black");
    expect(textInk("white")).toBe("white");
    expect(textInk("#188038")).toBe("black");
    expect(textInk("#fbbc04")).toBe("white");
  });

  it("maps fill to a black block or nothing, keeping legacy names", () => {
    expect(fillInk(undefined)).toBe("none");
    expect(fillInk("none")).toBe("none");
    expect(fillInk("black")).toBe("black");
    expect(fillInk("#1a73e8")).toBe("black");
    expect(fillInk("#ffffff")).toBe("none");
  });

  it("turns legacy names into hex for the controls", () => {
    expect(toHex("black", "#111111")).toBe("#000000");
    expect(toHex("white", "#111111")).toBe("#ffffff");
    expect(toHex("none", "#111111")).toBe("#111111");
    expect(toHex(undefined, "#111111")).toBe("#111111");
    expect(toHex("#ABCDEF", "#111111")).toBe("#abcdef");
  });
});
