// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import {
  defaultStickerTemplate,
  MAX_CUSTOM_TEXTS,
} from "@/lib/sticker-template";
import { newTextElement } from "./add-field-elements";
import { useEditingText } from "./use-editing-text";

const overlaps = (
  a: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  b: { xMm: number; yMm: number; widthMm: number; heightMm: number },
) =>
  a.xMm < b.xMm + b.widthMm &&
  b.xMm < a.xMm + a.widthMm &&
  a.yMm < b.yMm + b.heightMm &&
  b.yMm < a.yMm + a.heightMm;

function expectInsideMargins(box: ReturnType<typeof newTextElement>) {
  const { widthMm, heightMm, marginMm } = defaultStickerTemplate;
  expect(box.xMm).toBeGreaterThanOrEqual(marginMm);
  expect(box.yMm).toBeGreaterThanOrEqual(marginMm);
  expect(box.xMm + box.widthMm).toBeLessThanOrEqual(widthMm - marginMm);
  expect(box.yMm + box.heightMm).toBeLessThanOrEqual(heightMm - marginMm);
}

// The default 40x60 mm label with only these areas taken.
const blocked = (
  ...areas: {
    xMm: number;
    yMm: number;
    widthMm: number;
    heightMm: number;
  }[]
) => ({
  ...defaultStickerTemplate,
  elements: areas.map((area) => ({
    ...defaultStickerTemplate.elements[0],
    ...area,
  })),
});

describe("newTextElement placement", () => {
  it("shrinks into a gap instead of covering the default fields", () => {
    const added = newTextElement(defaultStickerTemplate);
    expect(
      defaultStickerTemplate.elements.some((e) => overlaps(added, e)),
    ).toBe(false);
    expectInsideMargins(added);
  });

  it("shrinks its height before giving up any width", () => {
    // A full-width 4.5 mm gap, plus a narrow column that would fit a 6 mm box.
    const added = newTextElement(
      blocked(
        { xMm: 0, yMm: 0, widthMm: 40, heightMm: 20 },
        { xMm: 14, yMm: 24.5, widthMm: 26, heightMm: 35.5 },
        { xMm: 0, yMm: 40, widthMm: 14, heightMm: 20 },
      ),
    );
    expect(added).toMatchObject({ yMm: 20, widthMm: 30, heightMm: 4 });
    expectInsideMargins(added);
  });

  it("narrows into a column too tight for the full width", () => {
    const full = blocked({ xMm: 14, yMm: 0, widthMm: 26, heightMm: 60 });
    const added = newTextElement(full);
    expect(added).toMatchObject({ xMm: 2, yMm: 2, widthMm: 10, heightMm: 6 });
    expect(full.elements.some((e) => overlaps(added, e))).toBe(false);
    expectInsideMargins(added);
  });

  it("falls back to the margin corner when the label is full", () => {
    const full = {
      ...defaultStickerTemplate,
      elements: [
        {
          ...defaultStickerTemplate.elements[0],
          xMm: 0,
          yMm: 0,
          widthMm: 40,
          heightMm: 60,
        },
      ],
    };
    const added = newTextElement(full);
    expect(added).toMatchObject({ xMm: 2, yMm: 2, widthMm: 30, heightMm: 6 });
    expectInsideMargins(added);
  });
});

describe("addTextBox", () => {
  it("adds one element", () => {
    const add = vi.fn();
    const { result } = renderHook(() => useEditingText());
    result.current.addTextBox(defaultStickerTemplate, add);
    expect(add).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the sticker already has the maximum texts", () => {
    const text = { ...newTextElement(defaultStickerTemplate) };
    const full = {
      ...defaultStickerTemplate,
      elements: [
        ...defaultStickerTemplate.elements,
        ...Array.from({ length: MAX_CUSTOM_TEXTS }, (_, i) => ({
          ...text,
          id: `30000000-0000-4000-8000-00000000020${i}`,
        })),
      ],
    };
    const add = vi.fn();
    const { result } = renderHook(() => useEditingText());
    result.current.addTextBox(full, add);
    expect(add).not.toHaveBeenCalled();
  });
});
