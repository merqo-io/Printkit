// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
vi.mock("./actions", () => ({
  saveStickerDesign: vi.fn(),
  uploadStickerLogo: vi.fn(),
  removeStickerLogo: vi.fn(),
}));
import { defaultStickerTemplate } from "@/lib/sticker-template";
import { StickerDesigner } from "./sticker-designer";

const undo = () => screen.getByRole("button", { name: "Undo" });
const press = (name: string) =>
  screen.getByRole("button", { name }).getAttribute("aria-pressed");
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("Editing card text styling", () => {
  it("toggles italic and underline, each one Undo step", () => {
    render(<StickerDesigner initialTemplate={defaultStickerTemplate} />);
    for (const name of ["Italic", "Underline"]) {
      expect(press(name)).toBe("false");
      click(name);
      expect(press(name)).toBe("true");
      fireEvent.click(undo());
      expect(press(name)).toBe("false");
    }
  });

  it("picks text colour and fill, each one Undo step", () => {
    render(<StickerDesigner initialTemplate={defaultStickerTemplate} />);
    expect(press("Black text")).toBe("true");
    expect(press("No fill")).toBe("true");
    click("White text");
    expect(press("White text")).toBe("true");
    expect(press("Black fill")).toBe("true");
    fireEvent.click(undo());
    expect(press("Black text")).toBe("true");
    expect(press("No fill")).toBe("true");
    click("Black fill");
    click("White text");
    click("No fill");
    expect(press("Black text")).toBe("true");
    expect(press("No fill")).toBe("true");
    fireEvent.click(undo());
    expect(press("White text")).toBe("true");
    expect(press("Black fill")).toBe("true");
    expect(screen.getByRole("group", { name: "Text colour" })).toHaveAttribute(
      "title",
      expect.stringContaining("1-bit"),
    );
  });

  it("shows the size with one decimal and rounds typed values", () => {
    render(<StickerDesigner initialTemplate={defaultStickerTemplate} />);
    const input = screen.getByRole("spinbutton", { name: "Text size" });
    expect(input).toHaveValue(6);
    expect(input).toHaveAttribute("step", "0.1");
    fireEvent.change(input, { target: { value: "3.46" } });
    fireEvent.blur(input);
    const toolbar = screen.getByRole("group", { name: /Quick edit/ });
    expect(within(toolbar).getByRole("status")).toHaveTextContent("3.5");
    expect(input).toHaveValue(3.5);
  });

  it("keeps the size field wide enough for 30.0 with the mm suffix", () => {
    render(<StickerDesigner initialTemplate={defaultStickerTemplate} />);
    const input = screen.getByRole("spinbutton", { name: "Text size" });
    // jsdom has no layout, so pin the classes that give the content box room (about 39px for "2.3").
    expect(input.closest(".w-24")).not.toBeNull();
    expect(input).toHaveClass("pr-10");
    expect(input.className).toContain("appearance:textfield");
  });
});
