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

describe("newTextElement placement", () => {
  it("shrinks into a gap instead of covering the default fields", () => {
    const added = newTextElement(defaultStickerTemplate);
    expect(
      defaultStickerTemplate.elements.some((e) => overlaps(added, e)),
    ).toBe(false);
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
    expect([added.xMm, added.yMm]).toEqual([2, 2]);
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
