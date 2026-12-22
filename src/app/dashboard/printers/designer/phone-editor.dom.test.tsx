// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ testPrint: vi.fn(), save: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendTestPrint: mocks.testPrint }));
vi.mock("./actions", () => ({
  saveStickerDesign: mocks.save,
  uploadStickerLogo: vi.fn(),
  removeStickerLogo: vi.fn(),
}));
import { StickerDesigner } from "./sticker-designer";
import { defaultStickerTemplate } from "@/lib/sticker-template";
import { PHONE_QUERY } from "./use-phone";

const online = {
  model: "FP-N20W",
  connector: "cloud_poll" as const,
  labelWidthMm: 40,
  labelHeightMm: 60,
};

const listeners = new Set<() => void>();
let phoneNow = false;

function phoneViewport(phone: boolean) {
  phoneNow = phone;
  listeners.clear();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return phoneNow && query === PHONE_QUERY;
    },
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  }));
}

function flipViewport(phone: boolean) {
  phoneNow = phone;
  act(() => listeners.forEach((listener) => listener()));
}

const bar = () => screen.getByRole("navigation", { name: "Editor tools" });
const tool = (name: string) => within(bar()).getByRole("button", { name });
const selectFirst = () =>
  fireEvent.click(screen.getAllByRole("button", { name: /^Select / })[0]);

const titleOf = (dialog: HTMLElement) =>
  document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")
    ?.textContent;

// Radix keeps a closing dialog mounted until its animation ends, which jsdom never runs.
function slowSheetClose() {
  const original = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((node, pseudo) => {
    const style = original(node, pseudo);
    if (!(node instanceof HTMLElement) || !("phoneSheet" in node.dataset)) {
      return style;
    }
    const name = () => (node.dataset.state === "closed" ? "sheet-out" : "none");
    return new Proxy(style, {
      get: (target, key) =>
        key === "animationName" ? name() : Reflect.get(target, key),
    });
  });
}

describe("phone editor", () => {
  beforeEach(() => {
    mocks.testPrint.mockReset();
    phoneViewport(true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("marks the phone shell so the dashboard wrapper can fit the viewport", async () => {
    const { readFileSync } = await import("node:fs");
    const { container } = render(
      <StickerDesigner locationId="b1" printer={online} />,
    );
    expect(container.querySelector("[data-designer-phone]")).not.toBeNull();
    flipViewport(false);
    expect(container.querySelector("[data-designer-phone]")).toBeNull();
    const layout = readFileSync("src/app/dashboard/layout.tsx", "utf8");
    for (const cls of [
      "max-sm:has-[[data-designer-phone]]:min-h-dvh",
      "max-sm:group-has-[[data-designer-phone]]/dash:hidden",
      "max-sm:group-has-[[data-designer-phone]]/dash:py-0",
    ]) {
      expect(layout).toContain(cls);
    }
  });

  it("leaves the desktop layout alone above the phone breakpoint", () => {
    phoneViewport(false);
    render(<StickerDesigner locationId="b1" printer={online} />);
    expect(
      screen.queryByRole("navigation", { name: "Editor tools" }),
    ).toBeNull();
    expect(
      screen.getByRole("region", { name: "Sticker settings" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("group", { name: /Quick edit/ }).textContent,
    ).not.toContain("More");
  });

  it("drops the side column and shows a bar whose items all carry visible text", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    expect(
      screen.queryByRole("region", { name: "Sticker settings" }),
    ).toBeNull();
    for (const label of [
      "Add",
      "Layers",
      "Label size",
      "Preview",
      "Print test",
    ]) {
      expect(
        within(bar()).getByRole("button", { name: label }).textContent,
      ).toBe(label);
    }
  });

  it("starts with nothing selected so the bar shows the top-level tools", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    expect(tool("Layers")).toBeTruthy();
    expect(within(bar()).queryByRole("button", { name: "Done" })).toBeNull();
    expect(screen.queryByRole("group", { name: /Quick edit/ })).toBeNull();
  });

  it("keeps the first field selected on first load above the phone breakpoint", () => {
    phoneViewport(false);
    render(<StickerDesigner locationId="b1" printer={online} />);
    expect(screen.getByRole("group", { name: /Quick edit/ })).toBeTruthy();
  });

  it("offers field actions when a field is selected and Done deselects", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    for (const label of [
      "Bold",
      "Italic",
      "Colour",
      "Text",
      "Position",
      "Done",
    ]) {
      expect(tool(label)).toBeTruthy();
    }
    // Underline lives in the Text sheet and More menu so the bar fits 360px.
    expect(
      within(bar()).queryByRole("button", { name: "Underline" }),
    ).toBeNull();
    expect(
      within(bar()).queryByRole("button", { name: "Align on sticker" }),
    ).toBeNull();
    expect(within(bar()).queryByRole("button", { name: "Add" })).toBeNull();
    fireEvent.click(tool("Done"));
    expect(tool("Layers")).toBeTruthy();
    expect(within(bar()).queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("toggles bold and italic, each as one Undo step", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    for (const label of ["Bold", "Italic"]) {
      const before = tool(label).getAttribute("aria-pressed");
      fireEvent.click(tool(label));
      expect(tool(label).getAttribute("aria-pressed")).not.toBe(before);
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(tool(label).getAttribute("aria-pressed")).toBe(before);
    }
  });

  it("opens a sheet for each tool and closes it with Escape or Close", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    await user.click(tool("Layers"));
    expect(screen.getByRole("dialog", { name: "Layers" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(tool("Label size"));
    const sheet = screen.getByRole("dialog", { name: "Label size" });
    expect(within(sheet).getByLabelText("Width (mm)")).toBeTruthy();
    await user.click(within(sheet).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(tool("Add"));
    expect(
      within(screen.getByRole("dialog", { name: "Add" })).getByRole("button", {
        name: "Add text",
      }),
    ).toBeTruthy();
  });

  it("adds a field from the Add sheet, selecting it and closing the sheet", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    await user.click(tool("Add"));
    await user.click(screen.getByRole("button", { name: "Add text" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tool("Done")).toBeTruthy();
  });

  it("edits size, alignment and colour from the Text style sheet", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    await user.click(tool("Text"));
    const sheet = screen.getByRole("dialog", { name: /^Text style/ });
    const size = within(sheet).getByLabelText("Text size") as HTMLInputElement;
    const before = Number(size.value);
    await user.click(
      within(sheet).getByRole("button", { name: "Increase font size" }),
    );
    expect(Number(size.value)).toBeGreaterThan(before);
    await user.click(
      within(sheet).getByRole("button", { name: "Align center" }),
    );
    expect(
      within(sheet)
        .getByRole("button", { name: "Align center" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(sheet).getByRole("button", { name: /^Fill colour/ }),
    ).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Italic" })).toBeTruthy();
    expect(
      within(sheet).queryByRole("group", { name: "Text colour" }),
    ).toBeNull();
  });

  it("opens the text colour palette from the bar's Colour button", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    await user.click(tool("Colour"));
    const sheet = screen.getByRole("dialog", { name: /^Text colour/ });
    expect(
      within(sheet).getByRole("group", { name: "Text colour" }),
    ).toBeTruthy();
    expect(
      within(sheet).getByRole("button", { name: /^Fill colour/ }),
    ).toBeTruthy();
    // Only colours: none of the Text style sheet's controls.
    expect(within(sheet).queryByLabelText("Text size")).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Bold" })).toBeNull();
  });

  it("shows a visible Size label and a separate style row in the Text style sheet", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    await user.click(tool("Text"));
    const sheet = screen.getByRole("dialog", { name: /^Text style/ });
    expect(within(sheet).getByText("Size")).toBeTruthy();
    expect(
      within(sheet).getByRole("heading", { name: "Text", hidden: true })
        .className,
    ).toContain("sr-only");
    const boldRow = within(sheet).getByRole("button", {
      name: "Bold",
    }).parentElement;
    expect(
      within(boldRow as HTMLElement).queryByLabelText("Text size"),
    ).toBeNull();
  });

  it("pins Done beside the tools instead of scrolling it", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    const done = tool("Done");
    expect(done.closest("[class*='border-l']")).not.toBeNull();
    expect(bar().innerHTML).not.toContain("overflow-x-auto");
  });

  it("has one Position sheet with the align grid and exact fields", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    await user.click(tool("Position"));
    const sheet = screen.getByRole("dialog", { name: /^Position/ });
    expect(
      within(sheet).getByRole("group", { name: "Align on sticker" }),
    ).toBeTruthy();
    expect(within(sheet).getByLabelText("Left (mm)")).toBeTruthy();
    expect(within(sheet).getByLabelText("Top (mm)")).toBeTruthy();
  });

  it("lists every action in the More menu and opens sheets from it", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    const chip = () => screen.getByRole("group", { name: /Quick edit/ });
    await user.click(
      within(chip()).getByRole("button", { name: /More options/ }),
    );
    const menu = screen.getByRole("menu");
    for (const name of [
      "Text style",
      "Text colour",
      "Bold",
      "Italic",
      "Underline",
      "Align text left",
      "Align text center",
      "Align text right",
      "Position",
      "Lock",
      "Delete",
    ]) {
      expect(
        within(menu).queryByRole("menuitem", { name }) ??
          within(menu).queryByRole("menuitemcheckbox", { name }) ??
          within(menu).queryByRole("menuitemradio", { name }),
      ).toBeTruthy();
    }
    for (const name of [
      "Align text left",
      "Align text center",
      "Align text right",
    ]) {
      expect(
        within(menu)
          .getByRole("menuitemradio", { name })
          .querySelector("svg.lucide"),
      ).toBeTruthy();
    }
    await user.click(
      within(menu).getByRole("menuitem", { name: "Text style" }),
    );
    expect(screen.getByRole("dialog", { name: /^Text style/ })).toBeTruthy();
    // The sheet owns focus after a hand-off; the menu must not pull it back to the chip.
    expect(
      document.activeElement?.closest(
        "[role='group'][aria-label^='Quick edit']",
      ),
    ).toBeNull();
    await user.keyboard("{Escape}");
    const before = tool("Bold").getAttribute("aria-pressed");
    await user.click(
      within(chip()).getByRole("button", { name: /More options/ }),
    );
    await user.click(
      within(screen.getByRole("menu")).getByRole("menuitemcheckbox", {
        name: "Bold",
      }),
    );
    expect(tool("Bold").getAttribute("aria-pressed")).not.toBe(before);
  });

  it("deletes from the chip", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    const count = screen.getAllByRole("button", { name: /^Select / }).length;
    await user.click(
      within(screen.getByRole("group", { name: /Quick edit/ })).getByRole(
        "button",
        { name: /^Delete / },
      ),
    );
    expect(screen.getAllByRole("button", { name: /^Select / })).toHaveLength(
      count - 1,
    );
  });

  it("explains a blocked chip Delete with visible text on tap", async () => {
    const user = userEvent.setup();
    const [only] = defaultStickerTemplate.elements;
    render(
      <StickerDesigner
        initialTemplate={{ ...defaultStickerTemplate, elements: [only] }}
      />,
    );
    selectFirst();
    const chip = screen.getByRole("group", { name: /Quick edit/ });
    const del = within(chip).getByRole("button", { name: /^Delete / });
    expect(del.getAttribute("aria-disabled")).toBe("true");
    expect(within(chip).getByRole("status").textContent).toBe("");
    await user.click(del);
    expect(within(chip).getByRole("status").textContent).toMatch(
      /at least one item/,
    );
  });

  it("offers the same fields as the Layers Add menu in the Add sheet", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    await user.click(tool("Add"));
    const sheet = screen.getByRole("dialog", { name: "Add" });
    expect(
      within(sheet).getByRole("button", { name: "Add text" }),
    ).toBeTruthy();
    expect(
      within(sheet).getByRole("button", { name: /^Add logo$/ }),
    ).toBeTruthy();
  });

  it("explains a disabled Print test in a sheet instead of firing", async () => {
    const user = userEvent.setup();
    render(
      <StickerDesigner
        locationId="b1"
        printer={{ ...online, offline: true }}
      />,
    );
    const print = tool("Print test");
    expect(print.getAttribute("aria-disabled")).toBe("true");
    await user.click(print);
    expect(screen.getByRole("status").textContent).toMatch(/offline/i);
    expect(mocks.testPrint).not.toHaveBeenCalled();
  });

  it("prints a test label from the bar when printing is available", async () => {
    mocks.testPrint.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    mocks.save.mockResolvedValue({ ok: true });
    await user.click(tool("Print test"));
    expect(mocks.testPrint).toHaveBeenCalled();
  });

  it("closes a sheet from the backdrop and returns focus to the tool", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    await user.click(tool("Layers"));
    expect(screen.getByRole("dialog", { name: "Layers" })).toBeTruthy();
    const overlay = document.querySelector("[data-slot='dialog-overlay']");
    expect(overlay).not.toBeNull();
    await user.click(overlay as Element);
    expect(screen.queryByRole("dialog")).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(tool("Layers"));
  });

  it("ignores a Preview tap while a preview is already rendering", () => {
    const pending = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", pending);
    render(<StickerDesigner locationId="b1" printer={online} />);
    fireEvent.click(tool("Preview"));
    expect(pending).toHaveBeenCalledTimes(1);
    const busy = screen.getByRole("button", {
      name: "Rendering…",
      hidden: true,
    });
    fireEvent.click(busy);
    expect(pending).toHaveBeenCalledTimes(1);
  });

  it("resets the chip's explanation when another field is selected", async () => {
    const user = userEvent.setup();
    const locked = defaultStickerTemplate.elements
      .slice(0, 2)
      .map((element) => ({ ...element, locked: true }));
    render(
      <StickerDesigner
        initialTemplate={{ ...defaultStickerTemplate, elements: locked }}
      />,
    );
    const chip = () => screen.getByRole("group", { name: /Quick edit/ });
    const buttons = screen.getAllByRole("button", { name: /^Select / });
    fireEvent.click(buttons[0]);
    await user.click(within(chip()).getByRole("button", { name: /^Delete / }));
    expect(within(chip()).getByRole("status").textContent).toBe(
      "Unlock to delete",
    );
    fireEvent.click(buttons[1]);
    expect(within(chip()).getByRole("status").textContent).toBe("");
  });

  it("keeps the sheet title and body while it closes", async () => {
    const user = userEvent.setup();
    slowSheetClose();
    render(<StickerDesigner locationId="b1" printer={online} />);
    await user.click(tool("Layers"));
    const body = screen.getByRole("dialog", { name: "Layers" }).textContent;
    await user.keyboard("{Escape}");
    const closing = screen.getByRole("dialog", { hidden: true });
    expect(titleOf(closing)).toBe("Layers");
    expect(closing.textContent).toBe(body);
  });

  it("keeps a field sheet's title when the selection clears while it closes", async () => {
    const user = userEvent.setup();
    slowSheetClose();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    await user.click(tool("Position"));
    const title = titleOf(screen.getByRole("dialog", { name: /^Position: / }));
    await user.keyboard("{Escape}");
    fireEvent.click(screen.getByLabelText("Sticker preview"));
    expect(titleOf(screen.getByRole("dialog", { hidden: true }))).toBe(title);
  });

  it("sizes the page's bottom space from the bar's published height", () => {
    const { unmount } = render(
      <StickerDesigner locationId="b1" printer={online} />,
    );
    expect(bar().className).toContain("pb-[env(safe-area-inset-bottom)]");
    expect(
      document.querySelector("[class*='pb-[var(--designer-bar,']"),
    ).not.toBeNull();
    expect(
      document.documentElement.style.getPropertyValue("--designer-bar"),
    ).toMatch(/^\d+px$/);
    unmount();
    expect(
      document.documentElement.style.getPropertyValue("--designer-bar"),
    ).toBe("");
  });

  it("publishes the preview area's top edge as --designer-top on phones", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    const shell = document.querySelector<HTMLElement>(
      "[class*='pb-[var(--designer-bar,']",
    );
    expect(shell?.style.getPropertyValue("--designer-top")).toMatch(/px$/);
    expect(document.querySelector("[data-canvas-area]")?.className).toContain(
      "var(--designer-bar,",
    );
  });

  it("keeps an empty status region mounted in the bar", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    expect(within(bar()).getByRole("status").textContent).toBe("");
    selectFirst();
    expect(within(bar()).getByRole("status").textContent).toBe("");
  });

  it("moves focus to the new text's editor when the control that opened a sheet is gone", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    await user.click(tool("Add"));
    await user.click(screen.getByRole("button", { name: "Add text" }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement).toBe(
      screen.getByLabelText("Edit text on the sticker"),
    );
  });

  it("sizes the label to the phone width minus a small gutter", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(390);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
    render(<StickerDesigner locationId="b1" printer={online} />);
    const canvas = document.querySelector<HTMLElement>("[data-sticker-canvas]");
    expect(canvas?.style.width).toBe("370px");
  });

  it("shows no chip on the first phone render and keeps the desktop first field selected", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    expect(screen.queryByRole("group", { name: /Quick edit/ })).toBeNull();
    cleanup();
    phoneViewport(false);
    render(<StickerDesigner locationId="b1" printer={online} />);
    expect(screen.getByRole("group", { name: /Quick edit/ })).toBeTruthy();
  });

  it("keeps an explicit selection when the viewport flips to desktop", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    expect(tool("Done")).toBeTruthy();
    flipViewport(false);
    expect(screen.getByRole("group", { name: /Quick edit/ })).toBeTruthy();
    expect(
      screen.getByRole("region", { name: "Sticker settings" }),
    ).toBeTruthy();
    flipViewport(true);
    expect(tool("Done")).toBeTruthy();
  });

  it("keeps Undo and Reset in the top toolbar with visible labels", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    const top = screen.getByRole("toolbar", { name: "Label design" });
    expect(within(top).getByRole("button", { name: "Undo" }).textContent).toBe(
      "Undo",
    );
    expect(
      within(top).getByRole("button", { name: "Reset preview" }).textContent,
    ).toBe("Reset");
    expect(
      within(top).getByRole("button", { name: "Save design" }),
    ).toBeTruthy();
    expect(
      within(top).queryByRole("button", { name: /preview the/i }),
    ).toBeNull();
  });
});
