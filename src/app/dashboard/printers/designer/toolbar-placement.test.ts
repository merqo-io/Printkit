import { describe, expect, it } from "vitest";
import { placeToolbar } from "./toolbar-placement";

const visible = { left: 100, top: 100, right: 500, bottom: 400 };
const toolbar = { width: 200, height: 40 };
const origin = { left: 50, top: 60 };
const place = (element: Parameters<typeof placeToolbar>[0]["element"]) =>
  placeToolbar({ element, toolbar, visible, origin });

describe("placeToolbar", () => {
  it("sits above the element, left-aligned, relative to the origin", () => {
    const result = place({ left: 200, top: 250, right: 300, bottom: 280 });
    expect(result).toEqual({
      left: 150,
      top: 250 - 26 - 40 - 60,
      below: false,
      maxWidth: 400,
    });
  });

  it("flips below when there is no room at the top", () => {
    const result = place({ left: 200, top: 110, right: 300, bottom: 140 });
    expect(result).toEqual({
      left: 150,
      top: 140 + 8 - 60,
      below: true,
      maxWidth: 400,
    });
  });

  it("slides left to stay inside the right edge", () => {
    expect(place({ left: 450, top: 250, right: 480, bottom: 280 }).left).toBe(
      500 - 200 - 50,
    );
  });

  it("stays inside the left edge", () => {
    expect(place({ left: 20, top: 250, right: 60, bottom: 280 }).left).toBe(
      100 - 50,
    );
  });

  it("is held inside the bottom edge when flipped near it", () => {
    const result = place({ left: 200, top: 90, right: 300, bottom: 395 });
    expect(result.top).toBe(400 - 40 - 60);
  });

  it("picks the side with more room when neither side fits", () => {
    const tall = { left: 200, top: 130, right: 300, bottom: 370 };
    const roomBelow = { left: 200, top: 120, right: 300, bottom: 340 };
    const roomAbove = { left: 200, top: 160, right: 300, bottom: 390 };
    expect(place(tall).below).toBe(false);
    expect(place(roomBelow).below).toBe(true);
    expect(place(roomAbove).below).toBe(false);
  });

  it("pins to the left when the toolbar is wider than the area", () => {
    const wide = placeToolbar({
      element: { left: 300, top: 250, right: 320, bottom: 280 },
      toolbar: { width: 600, height: 40 },
      visible,
      origin,
    });
    expect(wide.left).toBe(100 - 50);
  });

  it("caps the width at the visible area so a long toolbar scrolls, not wraps", () => {
    expect(
      place({ left: 200, top: 250, right: 300, bottom: 280 }).maxWidth,
    ).toBe(400);
  });

  it("keeps a clamped toolbar off the element on a narrow area", () => {
    const narrow = { left: 0, top: 0, right: 335, bottom: 448 };
    const result = placeToolbar({
      element: { left: 40, top: 150, right: 295, bottom: 300 },
      toolbar: { width: 335, height: 48 },
      visible: narrow,
      origin: { left: 0, top: 0 },
    });
    expect(result.left).toBe(0);
    expect(result.top + 48).toBeLessThanOrEqual(150);
  });
});
