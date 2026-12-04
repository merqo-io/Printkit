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
import { defaultStickerTemplate } from "@/lib/sticker-template";
import { StickerDesigner } from "./sticker-designer";

const logoPath =
  "00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000003.png";
const template = {
  ...defaultStickerTemplate,
  elements: [
    ...defaultStickerTemplate.elements,
    {
      id: "20000000-0000-4000-8000-000000000001",
      kind: "logo" as const,
      path: logoPath,
      xMm: 6,
      yMm: 40,
      widthMm: 10,
      heightMm: 10,
    },
  ],
};

const x = () => screen.getByLabelText("Left (mm)");
const undo = () => screen.getByRole("button", { name: "Undo" });
const type = (value: string) => {
  fireEvent.change(x(), { target: { value } });
  fireEvent.blur(x());
};

function renderDesigner() {
  render(<StickerDesigner initialTemplate={template} />);
  fireEvent.click(screen.getByRole("button", { name: "Logo" }));
}

describe("sticker designer Undo", () => {
  it("keeps the selected element after Undo", () => {
    renderDesigner();
    type("8");
    expect(x()).toHaveValue(8);
    fireEvent.click(undo());
    expect(screen.getByRole("button", { name: "Logo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(x()).toHaveValue(6);
  });

  it("undoes N typed edits with exactly N Undo clicks", () => {
    renderDesigner();
    type("8");
    type("9");
    type("10");
    expect(x()).toHaveValue(10);
    fireEvent.click(undo());
    fireEvent.click(undo());
    fireEvent.click(undo());
    expect(x()).toHaveValue(6);
    expect(undo()).toBeDisabled();
  });

  it("folds keystrokes of one typed edit into one Undo entry", () => {
    renderDesigner();
    fireEvent.focus(x());
    fireEvent.change(x(), { target: { value: "7" } });
    fireEvent.change(x(), { target: { value: "75" } });
    fireEvent.change(x(), { target: { value: "20" } });
    expect(x()).toHaveValue(20);
    fireEvent.blur(x());
    fireEvent.click(undo());
    expect(x()).toHaveValue(6);
    expect(undo()).toBeDisabled();
  });

  it("adds no history when blur leaves the value unchanged", () => {
    renderDesigner();
    fireEvent.change(x(), { target: { value: "6" } });
    fireEvent.blur(x());
    expect(undo()).toBeDisabled();
  });
});
