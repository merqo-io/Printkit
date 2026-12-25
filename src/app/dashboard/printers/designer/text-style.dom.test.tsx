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
import { portraitStickerTemplate } from "@/test/fixtures/portrait-sticker-template";
import { StickerDesigner } from "./sticker-designer";

const undo = () => screen.getByRole("button", { name: "Undo" });
const press = (name: string) =>
  screen.getByRole("button", { name }).getAttribute("aria-pressed");
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("Editing card text styling", () => {
  it("toggles italic and underline, each one Undo step", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    for (const name of ["Italic", "Underline"]) {
      expect(press(name)).toBe("false");
      click(name);
      expect(press(name)).toBe("true");
      fireEvent.click(undo());
      expect(press(name)).toBe("false");
    }
  });

  it("picks text colour and fill from the palette, each one Undo step", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const bar = (kind: string) =>
      screen.getByTestId(`${kind}-color-bar`).style.backgroundColor;
    expect(bar("text")).toBe("rgb(0, 0, 0)");
    expect(bar("fill")).toBe("");
    click(/^Text colour #000000, prints black$/);
    const palette = screen.getByRole("group", { name: "Text colour" });
    expect(within(palette).getByText("Prints black.")).toBeVisible();
    expect(press("Black")).toBe("true");
    click("White");
    expect(bar("text")).toBe("rgb(255, 255, 255)");
    // Light text is invisible without a block behind it, so the fill follows, and says so.
    expect(bar("fill")).toBe("rgb(0, 0, 0)");
    expect(palette).toHaveTextContent(
      "Added a black fill so white text shows.",
    );
    expect(palette).toHaveTextContent("Prints white on a black block.");
    fireEvent.click(undo());
    expect(bar("text")).toBe("rgb(0, 0, 0)");
    expect(bar("fill")).toBe("");
  });

  it("clears the fill and darkens light text with it, saying so", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    click(/^Text colour /);
    click("White");
    click(/^Fill colour /);
    click("No fill");
    expect(screen.getByTestId("text-color-bar").style.backgroundColor).toBe(
      "rgb(0, 0, 0)",
    );
    expect(press("No fill")).toBe("true");
    expect(
      screen.getByRole("group", { name: "Fill colour" }),
    ).toHaveTextContent("Text turned black");
  });

  it("offers only dark fill presets and calls light fills out", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    click(/^Fill colour /);
    const palette = screen.getByRole("group", { name: "Fill colour" });
    for (const name of ["Black", "Red", "Blue"])
      expect(within(palette).getByRole("button", { name })).toBeVisible();
    for (const name of ["White", "Yellow", "Orange", "Light grey"])
      expect(within(palette).queryByRole("button", { name })).toBeNull();
    fireEvent.change(screen.getByLabelText("Custom fill colour"), {
      target: { value: "#ffee00" },
    });
    expect(palette).toHaveTextContent("This fill prints nothing.");
  });

  it("takes a custom colour from the native picker live, as one Undo step", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    click(/^Fill colour /);
    const custom = screen.getByLabelText("Custom fill colour");
    fireEvent.change(custom, { target: { value: "#1a73e8" } });
    expect(
      screen.getByRole("group", { name: "Fill colour" }),
    ).toHaveTextContent("Prints a black block.");
    fireEvent.change(custom, { target: { value: "#1a73e9" } });
    expect(screen.getByTestId("fill-color-bar").style.backgroundColor).toBe(
      "rgb(26, 115, 233)",
    );
    expect(
      screen.getByRole("button", {
        name: "Fill colour #1a73e9, prints a black block",
      }),
    ).toBeVisible();
    fireEvent.click(undo());
    expect(screen.getByTestId("fill-color-bar").style.backgroundColor).toBe("");
  });

  it("keeps text colour and fill apart: A-and-bar versus bucket", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const text = screen.getByRole("button", { name: /^Text colour / });
    const fill = screen.getByRole("button", { name: /^Fill colour / });
    expect(text.querySelector("svg path")).not.toBeNull();
    expect(fill.querySelector("svg.lucide-paint-bucket")).not.toBeNull();
  });

  it("lays the sticker alignment buttons out as two labelled rows of three", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const grid = screen.getByRole("group", { name: "Align on sticker" });
    for (const name of ["Horizontal", "Vertical"]) {
      const row = within(grid).getByRole("group", { name });
      expect(within(row).getAllByRole("button")).toHaveLength(3);
    }
    expect(
      screen.getByRole("group", { name: "Text alignment" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Text", level: 3 }),
    ).toBeVisible();
  });

  it("allows 1.0 mm text and warns below 1.5 mm", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const input = screen.getByRole("spinbutton", { name: "Text size" });
    const hint = "Under 1.5 mm may not print clearly.";
    expect(input).toHaveAttribute("min", "1");
    expect(input).toHaveAttribute("aria-describedby", "small-text-hint");
    const region = document.getElementById("small-text-hint");
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveTextContent("");
    fireEvent.change(input, { target: { value: "1" } });
    fireEvent.blur(input);
    expect(input).toHaveValue(1);
    expect(document.getElementById("small-text-hint")).toBe(region);
    expect(region).toHaveTextContent(hint);
    fireEvent.change(input, { target: { value: "1.5" } });
    fireEvent.blur(input);
    expect(region).toHaveTextContent("");
    fireEvent.change(input, { target: { value: "0.9" } });
    fireEvent.blur(input);
    expect(input).toHaveValue(1.5);
  });

  it("shows the size with one decimal and rounds typed values", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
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
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const input = screen.getByRole("spinbutton", { name: "Text size" });
    // jsdom has no layout, so pin the classes that give the content box room (about 39px for "2.3").
    expect(input.closest(".w-24")).not.toBeNull();
    expect(input).toHaveClass("pr-10");
    expect(input.className).toContain("appearance:textfield");
  });
});
