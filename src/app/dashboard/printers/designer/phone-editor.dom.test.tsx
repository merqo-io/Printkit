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

describe("phone editor", () => {
  beforeEach(() => {
    mocks.testPrint.mockReset();
    phoneViewport(true);
  });
  afterEach(() => vi.unstubAllGlobals());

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
      "Text size",
      "Bold",
      "Position",
      "Align on sticker",
      "Delete",
      "Done",
    ]) {
      expect(tool(label)).toBeTruthy();
    }
    expect(within(bar()).queryByRole("button", { name: "Add" })).toBeNull();
    fireEvent.click(tool("Done"));
    expect(tool("Layers")).toBeTruthy();
    expect(within(bar()).queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("cycles alignment and toggles bold, each as one Undo step", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    fireEvent.click(tool("Align Left"));
    expect(tool("Align Center")).toBeTruthy();
    const before = tool("Bold").getAttribute("aria-pressed");
    fireEvent.click(tool("Bold"));
    expect(tool("Bold").getAttribute("aria-pressed")).not.toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(tool("Bold").getAttribute("aria-pressed")).toBe(before);
    expect(tool("Align Center")).toBeTruthy();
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

  it("edits the text size from its sheet", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    await user.click(tool("Text size"));
    const sheet = screen.getByRole("dialog", { name: "Text size" });
    const size = within(sheet).getByLabelText("Font size in millimetres");
    const before = Number(size.textContent);
    await user.click(within(sheet).getByRole("button", { name: "Larger" }));
    expect(Number(size.textContent)).toBeGreaterThan(before);
  });

  it("shows the field chip with Delete and More, and Delete removes the field", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    selectFirst();
    const chip = screen.getByRole("group", { name: /Quick edit/ });
    expect(
      within(chip).queryByRole("button", { name: /font size/i }),
    ).toBeNull();
    await user.click(
      within(chip).getByRole("button", { name: /More options/ }),
    );
    expect(screen.getByRole("dialog", { name: "Text size" })).toBeTruthy();
    await user.keyboard("{Escape}");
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
