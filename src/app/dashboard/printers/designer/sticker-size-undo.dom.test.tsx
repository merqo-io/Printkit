// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
vi.mock("./actions", () => ({
  saveStickerDesign: vi.fn(),
  uploadStickerLogo: vi.fn(),
  removeStickerLogo: vi.fn(),
}));
import { StickerDesigner } from "./sticker-designer";

const widthInput = () => screen.getByLabelText("Width (mm)");
const lengthInput = () => screen.getByLabelText("Length (mm)");
const left = () => screen.getByLabelText("Left (mm)");
const undo = () => screen.getByRole("button", { name: "Undo" });

/** Types digit by digit, as a user does, then leaves the input. */
function typeSize(input: HTMLElement, value: string) {
  fireEvent.focus(input);
  for (let i = 1; i <= value.length; i++) {
    fireEvent.change(input, { target: { value: value.slice(0, i) } });
  }
  fireEvent.blur(input);
}

describe("sticker size undo", () => {
  it("undoes a typed width in one step, restoring size and positions", () => {
    render(<StickerDesigner />);
    const startWidth = Number(widthInput().getAttribute("value"));
    const startLeft = Number(left().getAttribute("value"));
    typeSize(widthInput(), String(startWidth - 10));
    expect(widthInput()).toHaveValue(startWidth - 10);
    fireEvent.click(undo());
    expect(widthInput()).toHaveValue(startWidth);
    expect(left()).toHaveValue(startLeft);
  });

  it("makes width then length two Undo entries", () => {
    render(<StickerDesigner />);
    const startWidth = Number(widthInput().getAttribute("value"));
    const startLength = Number(lengthInput().getAttribute("value"));
    typeSize(widthInput(), String(startWidth - 10));
    typeSize(lengthInput(), String(startLength - 10));
    fireEvent.click(undo());
    expect(lengthInput()).toHaveValue(startLength);
    expect(widthInput()).toHaveValue(startWidth - 10);
    fireEvent.click(undo());
    expect(widthInput()).toHaveValue(startWidth);
  });
});
