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

const logoPath =
  "00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000003.png";
const withLogo = {
  ...portraitStickerTemplate,
  elements: [
    ...portraitStickerTemplate.elements,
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

const toolbar = () => screen.getByRole("group", { name: /Quick edit/ });
const inToolbar = (name: string) =>
  within(toolbar()).getByRole("button", { name });
const undo = () => screen.getByRole("button", { name: "Undo" });
const select = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const fontSize = () => within(toolbar()).getByRole("status");

describe("element mini-toolbar", () => {
  it("shows text controls for a field and follows the selection", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    expect(screen.getAllByRole("group", { name: /Quick edit/ })).toHaveLength(
      1,
    );
    expect(toolbar()).toHaveAccessibleName("Quick edit Order number");
    for (const name of [
      "Decrease font size",
      "Increase font size",
      "Toggle bold",
      "Align text left",
      "Align text center",
      "Align text right",
      "Delete Order number",
    ])
      expect(inToolbar(name)).toBeInTheDocument();
    select("Select Item name");
    expect(toolbar()).toHaveAccessibleName("Quick edit Item name");
  });

  it("shows only Delete for a logo", () => {
    render(<StickerDesigner initialTemplate={withLogo} />);
    select("Select logo");
    const buttons = within(toolbar()).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Delete Logo",
    ]);
  });

  it("steps the font size as one Undo entry per click", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    expect(fontSize()).toHaveTextContent("6.0");
    fireEvent.click(inToolbar("Increase font size"));
    expect(fontSize()).toHaveTextContent("6.1");
    fireEvent.click(inToolbar("Decrease font size"));
    fireEvent.click(inToolbar("Decrease font size"));
    expect(fontSize()).toHaveTextContent("5.9");
    fireEvent.click(undo());
    expect(fontSize()).toHaveTextContent("6.0");
    fireEvent.click(undo());
    expect(fontSize()).toHaveTextContent("6.1");
    fireEvent.click(undo());
    expect(fontSize()).toHaveTextContent("6.0");
  });

  it("toggles bold in one Undo step", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    expect(inToolbar("Toggle bold")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(inToolbar("Toggle bold"));
    expect(inToolbar("Toggle bold")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.click(undo());
    expect(inToolbar("Toggle bold")).toHaveAttribute("aria-pressed", "true");
  });

  it("toggles italic and underline from the toolbar, each one Undo step", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    for (const name of ["Toggle italic", "Toggle underline"]) {
      expect(inToolbar(name)).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(inToolbar(name));
      expect(inToolbar(name)).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(undo());
      expect(inToolbar(name)).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("changes the text alignment in one Undo step", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.click(inToolbar("Align text center"));
    expect(inToolbar("Align text center")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(inToolbar("Align text left")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.click(undo());
    expect(inToolbar("Align text left")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("deletes the selection and Undo brings it back", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.click(inToolbar("Delete Order number"));
    expect(
      screen.queryByRole("button", { name: "Select Order number" }),
    ).toBeNull();
    fireEvent.click(undo());
    expect(
      screen.getByRole("button", { name: "Select Order number" }),
    ).toBeInTheDocument();
  });

  it("blocks Delete when locked, hides edit controls and unlocks", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.click(screen.getByRole("button", { name: "Lock Order number" }));
    const remove = inToolbar("Delete Order number");
    expect(remove).toHaveAttribute("aria-disabled", "true");
    expect(remove).toHaveAccessibleDescription("Unlock to delete");
    remove.focus();
    expect(remove).toHaveFocus();
    fireEvent.click(remove);
    expect(
      screen.getByRole("button", { name: "Select Order number" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove field" }),
    ).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("button", { name: "Remove field" }));
    expect(
      screen.getByRole("button", { name: "Select Order number" }),
    ).toBeInTheDocument();
    expect(remove).toHaveAttribute("title", "Unlock to delete");
    expect(
      within(toolbar()).queryByRole("button", { name: "Toggle bold" }),
    ).toBeNull();
    fireEvent.click(inToolbar("Unlock to edit"));
    expect(inToolbar("Delete Order number")).not.toHaveAttribute(
      "aria-disabled",
    );
    expect(inToolbar("Toggle bold")).toBeInTheDocument();
  });

  it("disables Delete for the last remaining element", () => {
    render(
      <StickerDesigner
        initialTemplate={{
          ...portraitStickerTemplate,
          elements: [portraitStickerTemplate.elements[0]],
        }}
      />,
    );
    expect(inToolbar("Delete Order number")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    fireEvent.click(inToolbar("Delete Order number"));
    expect(
      screen.getByRole("button", { name: "Select Order number" }),
    ).toBeInTheDocument();
  });
});

describe("compact side panel", () => {
  it("collapses Position & size by default and toggles it", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const toggle = screen.getByRole("button", { name: /Position & size/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const left = screen.getByLabelText("Left (mm)");
    expect(left).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(left).toBeVisible();
    fireEvent.click(toggle);
    expect(left).not.toBeVisible();
  });

  it("aligns on the sticker with one Undo step per action", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Center horizontally on sticker" }),
    );
    // 40mm sticker, 24mm wide element
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(8);
    fireEvent.click(
      screen.getByRole("button", { name: "Place at bottom of sticker" }),
    );
    expect(screen.getByLabelText("Top (mm)")).toHaveValue(50);
    fireEvent.click(undo());
    expect(screen.getByLabelText("Top (mm)")).toHaveValue(3);
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(8);
    fireEvent.click(undo());
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(3);
  });

  it("disables align-on-sticker while locked", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    fireEvent.click(screen.getByRole("button", { name: "Lock Order number" }));
    expect(
      screen.getByRole("button", { name: "Center horizontally on sticker" }),
    ).toBeDisabled();
  });

  it("keeps Remove as an icon-only button with a name and tooltip", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const remove = screen.getByRole("button", { name: "Remove field" });
    expect(remove).toHaveAttribute("title", "Remove Order number");
    expect(remove.textContent).toBe("");
  });
});
