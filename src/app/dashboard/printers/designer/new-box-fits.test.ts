import { describe, expect, it } from "vitest";
import { renderStickerTemplate } from "@/lib/render-sticker-template";
import {
  stickerTemplateSchema,
  type StickerTemplate,
} from "@/lib/sticker-template";
import {
  addableFields,
  newFieldElement,
  newTextElement,
} from "./add-field-elements";
import { examples } from "./sticker-content";

const sizes = [
  [20, 20],
  [25, 25],
  [25, 100],
  [30, 20],
  [40, 30],
  [40, 60],
  [50, 30],
  [72, 100],
  [200, 500],
];

const empty = (widthMm: number, heightMm: number): StickerTemplate => ({
  version: 1,
  widthMm,
  heightMm,
  marginMm: 2,
  elements: [],
});

function saves(
  element: StickerTemplate["elements"][number],
  on: StickerTemplate,
) {
  const design = stickerTemplateSchema.parse({ ...on, elements: [element] });
  return renderStickerTemplate(design, examples).ok;
}

describe.each(sizes)("a new box on a %i x %i mm label", (width, height) => {
  const label = empty(width, height);

  it.each(addableFields(label))("can be saved for %s", (field) => {
    expect(saves(newFieldElement(label, field), label)).toBe(true);
  });

  it("can be saved for custom text, however full the label is", () => {
    // Rendering a large label is slow, so each box size is rendered once.
    const boxes = new Map<string, StickerTemplate["elements"][number]>();
    // Each pass leaves less room below the covering logo, forcing the smaller sizes.
    for (let free = 0; free <= 8; free += 0.5) {
      const covered = height - 4 - free;
      const crowded: StickerTemplate =
        covered < 2
          ? label
          : {
              ...label,
              elements: [
                {
                  id: "10000000-0000-4000-8000-0000000000aa",
                  kind: "logo",
                  path: "x",
                  xMm: 2,
                  yMm: 2,
                  widthMm: width - 4,
                  heightMm: covered,
                },
              ],
            };
      const box = newTextElement(crowded);
      boxes.set(`${box.widthMm} x ${box.heightMm}`, box);
    }
    for (const box of boxes.values()) expect(saves(box, label)).toBe(true);
  });
});
