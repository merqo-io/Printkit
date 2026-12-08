// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
vi.mock("./actions", () => ({
  saveStickerDesign: vi.fn(),
  uploadStickerLogo: vi.fn(),
  removeStickerLogo: vi.fn(),
}));
import { StickerDesigner } from "./sticker-designer";

function mockMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

describe("one-page desktop layout", () => {
  afterEach(() => {
    document.documentElement.style.removeProperty("overflow");
    vi.restoreAllMocks();
  });

  it("fills the viewport and stops the document scrolling on a large screen", () => {
    mockMedia(true);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      top: 180,
    } as DOMRect);
    const { container, unmount } = render(<StickerDesigner />);
    const shell = container.firstElementChild as HTMLElement;
    expect(shell.style.getPropertyValue("--designer-top")).toBe("180px");
    expect(document.documentElement.style.overflow).toBe("hidden");
    unmount();
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("leaves the document scrollable on a small screen", () => {
    mockMedia(false);
    const { container } = render(<StickerDesigner />);
    const shell = container.firstElementChild as HTMLElement;
    expect(shell.style.getPropertyValue("--designer-top")).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("scrolls the side panel on its own and stretches the canvas card to match", () => {
    mockMedia(true);
    render(<StickerDesigner />);
    const panel = screen.getByRole("region", { name: "Sticker settings" });
    expect(panel.className).toContain("lg:overflow-y-auto");
    const grid = panel.parentElement as HTMLElement;
    expect(grid.className).toContain("lg:grid-rows-[minmax(0,1fr)]");
    expect(grid.className).toContain("grid-cols-[minmax(0,1fr)]");
  });

  it("keeps the quick toolbar to one scrolling row", () => {
    mockMedia(false);
    render(<StickerDesigner />);
    const bar = screen.getByRole("group", { name: /Quick edit/ });
    expect(bar.className).toContain("flex-nowrap");
    expect(bar.className).toContain("overflow-x-auto");
    expect(bar.className).not.toContain("flex-wrap");
  });
});
