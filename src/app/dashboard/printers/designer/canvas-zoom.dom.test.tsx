// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
vi.mock("./actions", () => ({
  saveStickerDesign: vi.fn(),
  uploadStickerLogo: vi.fn(),
  removeStickerLogo: vi.fn(),
}));
import { portraitStickerTemplate } from "@/test/fixtures/portrait-sticker-template";
import { StickerDesigner } from "./sticker-designer";

const canvas = () => {
  const node = document.querySelector("[data-sticker-canvas]");
  if (!(node instanceof HTMLElement)) throw new Error("no canvas");
  return node;
};
const readout = () => screen.getByTestId("zoom-readout");
const area = () => screen.getByLabelText("Sticker preview");

describe("canvas zoom", () => {
  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
    // A 1000 x 700 preview area: a 40x60 label fits by height.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(700);
    // The canvas reports the width it was given, as a browser would.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const width = parseFloat((this as HTMLElement).style.width) || 0;
        return { width, height: 0 } as DOMRect;
      },
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it("fills the preview area at Fit, including a tall 50x60 label", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    // Height limits it: (700 - 64) * 40 / 60.
    expect(canvas().style.width).toBe("424px");
    expect(readout()).toHaveTextContent("100%");
  });

  it("pins the zoom control inside a wrapper that spans the canvas area", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const wrapper = area().parentElement as HTMLElement;
    expect(wrapper.className).not.toContain("self-start");
    expect(area().className).toContain("lg:flex-1");
    expect(wrapper).toContainElement(
      screen.getByRole("group", { name: "Zoom" }),
    );
  });

  it("fits a wide label by width", () => {
    render(
      <StickerDesigner
        printer={{
          model: "x",
          connector: "cloud_poll",
          labelWidthMm: 100,
          labelHeightMm: 30,
        }}
      />,
    );
    expect(canvas().style.width).toBe("936px");
  });

  it("zooms in and out within bounds and returns to Fit", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(readout()).toHaveTextContent("125%");
    expect(canvas().style.width).toBe("530px");
    for (let i = 0; i < 12; i++)
      fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(readout()).toHaveTextContent("25%");
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Fit to screen" }));
    expect(readout()).toHaveTextContent("100%");
    for (let i = 0; i < 12; i++)
      fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(readout()).toHaveTextContent("400%");
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeDisabled();
    // 26 clicks each re-render the whole designer, so this outlasts the 10s default on a loaded machine (measured alone: 8.8s here, 10.1s and failing on staging).
  }, 60_000);

  it("zooms with Ctrl or Cmd plus the wheel but not a plain wheel", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.wheel(area(), { deltaY: -100 });
    expect(readout()).toHaveTextContent("100%");
    fireEvent.wheel(area(), { deltaY: -100, ctrlKey: true });
    expect(readout()).toHaveTextContent("110%");
    fireEvent.wheel(area(), { deltaY: 100, metaKey: true });
    expect(readout()).toHaveTextContent("100%");
  });

  it.each([
    ["zoomed out", "Zoom out", 3],
    ["at Fit", "Zoom in", 0],
    ["zoomed in", "Zoom in", 3],
  ])("drags a field by the same millimetres %s", (_name, button, clicks) => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    for (let i = 0; i < clicks; i++)
      fireEvent.click(screen.getByRole("button", { name: button }));
    const widthPx = parseFloat(canvas().style.width);
    const field = screen.getByRole("button", { name: "Select Order number" });
    fireEvent.pointerDown(field, { clientX: 0, clientY: 0 });
    // 5 mm in screen pixels at this zoom level.
    fireEvent.pointerMove(field, { clientX: (5 * widthPx) / 40, clientY: 0 });
    fireEvent.pointerUp(field);
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(8);
  });
});
