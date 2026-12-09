// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
vi.mock("./actions", () => ({
  saveStickerDesign: vi.fn(),
  uploadStickerLogo: vi.fn(),
  removeStickerLogo: vi.fn(),
}));
import { StickerDesigner } from "./sticker-designer";
import { PHONE_QUERY } from "./use-phone";

type Listener = () => void;
const media = {
  matches: true,
  listeners: new Set<Listener>(),
  add: vi.fn(),
  remove: vi.fn(),
};
const observer = {
  callback: null as null | (() => void),
  observe: vi.fn(),
  disconnect: vi.fn(),
};

function setup({ matches = true, top = 180, height = 900 } = {}) {
  media.matches = matches;
  media.add = vi.fn((_: string, fn: Listener) => media.listeners.add(fn));
  media.remove = vi.fn((_: string, fn: Listener) => media.listeners.delete(fn));
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return query === PHONE_QUERY ? false : media.matches;
    },
    addEventListener: media.add,
    removeEventListener: media.remove,
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        observer.callback = callback;
      }
      observe = observer.observe;
      disconnect = observer.disconnect;
    },
  );
  window.innerHeight = height;
  window.scrollTo = vi.fn();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ top }) as DOMRect,
  );
  observer.observe = vi.fn();
  observer.disconnect = vi.fn();
}

const root = document.documentElement;
const shellOf = (container: HTMLElement) =>
  container.firstElementChild as HTMLElement;

describe("one-page desktop layout", () => {
  afterEach(() => {
    root.style.removeProperty("overflow");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("fills the viewport and locks the document when the shell fits", () => {
    setup();
    const { container, unmount } = render(<StickerDesigner />);
    expect(shellOf(container).style.getPropertyValue("--designer-top")).toBe(
      "180px",
    );
    expect(root.style.overflow).toBe("hidden");
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    unmount();
    expect(root.style.overflow).toBe("");
  });

  it("leaves the document scrollable when the minimum shell does not fit", () => {
    setup({ height: 600 });
    const { container } = render(<StickerDesigner />);
    expect(shellOf(container).style.getPropertyValue("--designer-top")).toBe(
      "180px",
    );
    expect(root.style.overflow).toBe("");
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("leaves the document scrollable on a small or touch screen", () => {
    setup({ matches: false });
    const { container } = render(<StickerDesigner />);
    expect(shellOf(container).style.getPropertyValue("--designer-top")).toBe(
      "",
    );
    expect(root.style.overflow).toBe("");
  });

  it("locks and unlocks as the window is resized", () => {
    setup({ height: 600 });
    render(<StickerDesigner />);
    expect(root.style.overflow).toBe("");
    window.innerHeight = 900;
    fireEvent(window, new Event("resize"));
    expect(root.style.overflow).toBe("hidden");
    window.innerHeight = 600;
    fireEvent(window, new Event("resize"));
    expect(root.style.overflow).toBe("");
  });

  it("re-evaluates when the media query changes", () => {
    setup();
    render(<StickerDesigner />);
    expect(root.style.overflow).toBe("hidden");
    media.matches = false;
    act(() => media.listeners.forEach((fn) => fn()));
    expect(root.style.overflow).toBe("");
  });

  it("restores the previous overflow and stops listening on unmount", () => {
    setup();
    root.style.overflow = "scroll";
    const { unmount } = render(<StickerDesigner />);
    expect(root.style.overflow).toBe("hidden");
    expect(observer.observe).toHaveBeenCalled();
    unmount();
    expect(root.style.overflow).toBe("scroll");
    expect(media.remove).toHaveBeenCalledWith("change", expect.any(Function));
    expect(observer.disconnect).toHaveBeenCalled();
    fireEvent(window, new Event("resize"));
    expect(root.style.overflow).toBe("scroll");
  });

  it("scrolls the side panel on its own and stretches the canvas card to match", () => {
    setup();
    render(<StickerDesigner />);
    const panel = screen.getByRole("region", { name: "Sticker settings" });
    expect(panel.className).toContain("lg:overflow-y-auto");
    const grid = panel.parentElement as HTMLElement;
    expect(grid.className).toContain("lg:grid-rows-[minmax(0,1fr)]");
    expect(grid.className).toContain("grid-cols-[minmax(0,1fr)]");
  });

  it("keeps the quick toolbar to one scrolling row", () => {
    setup({ matches: false });
    render(<StickerDesigner />);
    const bar = screen.getByRole("group", { name: /Quick edit/ });
    expect(bar.className).toContain("flex-nowrap");
    expect(bar.className).toContain("overflow-x-auto");
    expect(bar.className).not.toContain("flex-wrap");
  });
});
