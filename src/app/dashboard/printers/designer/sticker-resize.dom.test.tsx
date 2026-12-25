// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
vi.mock("./actions", () => ({
  saveStickerDesign: vi.fn(),
  uploadStickerLogo: vi.fn(),
  removeStickerLogo: vi.fn(),
}));
import { portraitStickerTemplate } from "@/test/fixtures/portrait-sticker-template";
import { StickerDesigner } from "./sticker-designer";

const width = () => screen.getByLabelText("Field width (mm)");
const height = () => screen.getByLabelText("Field height (mm)");

function handle(id: string) {
  const node = document.querySelector(`[data-resize-handle="${id}"]`);
  if (!(node instanceof HTMLElement)) throw new Error(`no ${id} handle`);
  return node;
}

describe("sticker designer resizing", () => {
  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
    // 40 mm sticker drawn 400 px wide, so 1 px is 0.1 mm.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      width: 400,
      height: 240,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 400,
      bottom: 240,
      toJSON: () => ({}),
    });
  });

  it("shows eight handles on the selected element only", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    expect(document.querySelectorAll("[data-resize-handle]")).toHaveLength(8);
  });

  it("draws the selection frame from theme tokens, not literal colours", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const frame = document.querySelector("[data-resize-frame]");
    expect(handle("se")).toHaveClass("border-primary", "bg-card");
    expect(frame?.innerHTML).not.toMatch(/blue-|bg-white/);
    const selected = document.querySelector("[aria-pressed='true']");
    expect(selected?.className).not.toMatch(/blue-/);
  });

  it("resizes live from a handle as one Undo step without an error", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const startWidth = Number(width().getAttribute("value"));
    const startHeight = Number(height().getAttribute("value"));
    fireEvent.pointerDown(handle("se"), { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(handle("se"), { clientX: 120, clientY: 110 });
    fireEvent.pointerMove(handle("se"), { clientX: 130, clientY: 120 });
    fireEvent.pointerUp(handle("se"));
    expect(width()).toHaveValue(startWidth + 3);
    expect(height()).toHaveValue(startHeight + 2);
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(width()).toHaveValue(startWidth);
    expect(height()).toHaveValue(startHeight);
  });

  it("clamps a drag to the printable margins instead of erroring", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.pointerDown(handle("se"), { clientX: 0, clientY: 0 });
    fireEvent.pointerMove(handle("se"), { clientX: 9000, clientY: 9000 });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(Number(width().getAttribute("value"))).toBeLessThanOrEqual(40);
  });

  it("resizes with Alt+Arrow and Ctrl+Shift+Arrow", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const startWidth = Number(width().getAttribute("value"));
    const element = document.querySelector("[data-element-id]");
    if (!element) throw new Error("no element");
    fireEvent.keyDown(element, { key: "ArrowLeft", altKey: true });
    expect(width()).toHaveValue(startWidth - 1);
    fireEvent.keyDown(element, {
      key: "ArrowRight",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(Number(width().getAttribute("value"))).toBeGreaterThan(startWidth);
  });
});

describe("number inputs", () => {
  it("does not reject a half-typed value and clamps on commit", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const input = width();
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value: "2" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(input, { target: { value: "20" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(width()).toHaveValue(20);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("clamps an oversized value to the margins on blur", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.change(width(), { target: { value: "999" } });
    fireEvent.blur(width());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(Number(width().getAttribute("value"))).toBeLessThan(999);
  });

  it("falls back to the current value when left empty", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const before = Number(width().getAttribute("value"));
    fireEvent.change(width(), { target: { value: "" } });
    fireEvent.blur(width());
    expect(width()).toHaveValue(before);
  });
});
