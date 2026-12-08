// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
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
import { PHONE_QUERY } from "./use-phone";

const online = {
  model: "FP-N20W",
  connector: "cloud_poll" as const,
  labelWidthMm: 40,
  labelHeightMm: 60,
};

function phoneViewport(phone: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: phone && query === PHONE_QUERY,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

const bar = () => screen.getByRole("navigation", { name: "Editor tools" });
const tool = (name: string) => within(bar()).getByRole("button", { name });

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
    fireEvent.click(tool("Done"));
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

  it("offers field actions when a field is selected and Done deselects", () => {
    render(<StickerDesigner locationId="b1" printer={online} />);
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
    await user.click(tool("Done"));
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
        name: "+ Text",
      }),
    ).toBeTruthy();
  });

  it("adds a field from the Add sheet, selecting it and closing the sheet", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
    await user.click(tool("Done"));
    await user.click(tool("Add"));
    await user.click(screen.getByRole("button", { name: "+ Text" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(tool("Done")).toBeTruthy();
  });

  it("edits the text size from its sheet", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner locationId="b1" printer={online} />);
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

  it("explains a disabled Print test in a sheet instead of firing", async () => {
    const user = userEvent.setup();
    render(
      <StickerDesigner
        locationId="b1"
        printer={{ ...online, offline: true }}
      />,
    );
    await user.click(tool("Done"));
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
    await user.click(tool("Done"));
    mocks.save.mockResolvedValue({ ok: true });
    await user.click(tool("Print test"));
    expect(mocks.testPrint).toHaveBeenCalled();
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
