// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../actions", () => ({ sendTestPrint: vi.fn() }));
vi.mock("./actions", () => ({
  saveStickerDesign: vi.fn(),
  uploadStickerLogo: vi.fn(),
  removeStickerLogo: vi.fn(),
}));
import {
  defaultStickerTemplate,
  MAX_CUSTOM_TEXTS,
} from "@/lib/sticker-template";
import { StickerDesigner } from "./sticker-designer";

const textId = "30000000-0000-4000-8000-000000000001";
const textElement = (id: string, text: string) => ({
  id,
  kind: "text" as const,
  text,
  xMm: 2,
  yMm: 30,
  widthMm: 20,
  heightMm: 6,
  fontSizeMm: 3,
  bold: false,
  align: "left" as const,
  color: "#ff0000",
  fill: "#0000ff",
});
const template = {
  ...defaultStickerTemplate,
  elements: [...defaultStickerTemplate.elements, textElement(textId, "Hello")],
};

const canvasText = () =>
  document.querySelector<HTMLElement>(`[data-element-id="${textId}"]`)!;
const editor = () => screen.getByLabelText("Edit text on the sticker");
const undo = () => screen.getByRole("button", { name: "Undo" });

describe("canvas colours", () => {
  it("shows the stored colours, and the mono result in Show as printed", () => {
    render(<StickerDesigner initialTemplate={template} />);
    expect(canvasText().style.color).toBe("rgb(255, 0, 0)");
    expect(canvasText().style.backgroundColor).toBe("rgb(0, 0, 255)");
    const toggle = screen.getByRole("button", { name: "Show as printed" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(canvasText().style.color).toBe("");
    expect(canvasText().style.backgroundColor).toBe("black");
    fireEvent.click(toggle);
    expect(canvasText().style.color).toBe("rgb(255, 0, 0)");
  });

  it("renders legacy names and a missing fill", () => {
    const legacy = {
      ...template,
      elements: [
        { ...textElement(textId, "Hi"), color: "white", fill: "black" },
        ...defaultStickerTemplate.elements,
      ],
    };
    render(<StickerDesigner initialTemplate={legacy} />);
    expect(canvasText().style.color).toBe("rgb(255, 255, 255)");
    expect(canvasText().style.backgroundColor).toBe("rgb(0, 0, 0)");
  });
});

describe("inline text editing", () => {
  function startEdit() {
    render(<StickerDesigner initialTemplate={template} />);
    fireEvent.doubleClick(canvasText());
  }

  it("commits on Enter as one Undo step", () => {
    startEdit();
    fireEvent.change(editor(), { target: { value: "Fresh" } });
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(screen.queryByLabelText("Edit text on the sticker")).toBeNull();
    expect(canvasText().textContent).toBe("Fresh");
    fireEvent.click(undo());
    expect(canvasText().textContent).toBe("Hello");
    expect(undo()).toBeDisabled();
  });

  it("commits on blur", () => {
    startEdit();
    fireEvent.change(editor(), { target: { value: "Blurred" } });
    fireEvent.blur(editor());
    expect(canvasText().textContent).toBe("Blurred");
  });

  it("cancels on Escape", () => {
    startEdit();
    fireEvent.change(editor(), { target: { value: "Nope" } });
    fireEvent.keyDown(editor(), { key: "Escape" });
    expect(canvasText().textContent).toBe("Hello");
    expect(undo()).toBeDisabled();
  });

  it("keeps the old text when emptied", () => {
    startEdit();
    fireEvent.change(editor(), { target: { value: "   " } });
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(canvasText().textContent).toBe("Hello");
    expect(undo()).toBeDisabled();
  });

  it("does not let typing reach the delete shortcut", () => {
    startEdit();
    fireEvent.keyDown(editor(), { key: "Backspace" });
    fireEvent.keyDown(editor(), { key: "z", ctrlKey: true });
    expect(editor()).toBeTruthy();
    expect(canvasText()).toBeTruthy();
  });

  it("does not edit data-bound fields on double-click", () => {
    render(<StickerDesigner initialTemplate={template} />);
    const field = document.querySelector<HTMLElement>(
      `[data-element-id="${defaultStickerTemplate.elements[0].id}"]`,
    )!;
    fireEvent.doubleClick(field);
    expect(screen.queryByLabelText("Edit text on the sticker")).toBeNull();
  });
});

describe("Add text", () => {
  it("adds a selected text box in edit mode, and Enter hands focus back to it", async () => {
    render(<StickerDesigner initialTemplate={defaultStickerTemplate} />);
    fireEvent.click(screen.getByRole("button", { name: "Add text" }));
    expect(editor()).toBeTruthy();
    fireEvent.change(editor(), { target: { value: "My words" } });
    fireEvent.keyDown(editor(), { key: "Enter" });
    expect(
      document.querySelector("[data-sticker-canvas]")?.textContent,
    ).toContain("My words");
    const added = document.querySelector<HTMLElement>(
      "[data-element-id]:not([data-element-id^='1000'])",
    )!;
    await waitFor(() => expect(document.activeElement).toBe(added));
  });

  it("is disabled with the reason when the sticker is full", () => {
    const full = {
      ...defaultStickerTemplate,
      elements: [
        ...defaultStickerTemplate.elements,
        ...Array.from({ length: MAX_CUSTOM_TEXTS }, (_, i) =>
          textElement(`30000000-0000-4000-8000-00000000010${i}`, "T"),
        ),
      ],
    };
    render(<StickerDesigner initialTemplate={full} />);
    const button = screen.getByRole("button", { name: "Add text" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    const reasonId = button.getAttribute("aria-describedby")!;
    expect(reasonId).toBeTruthy();
    expect(document.getElementById(reasonId)?.textContent).toContain(
      `at most ${MAX_CUSTOM_TEXTS}`,
    );
    fireEvent.click(button);
    expect(screen.queryByLabelText("Edit text on the sticker")).toBeNull();
  });
});

describe("order field hint", () => {
  it("explains that fields are filled from each order", () => {
    render(<StickerDesigner initialTemplate={defaultStickerTemplate} />);
    expect(
      screen.getByText(
        "Filled from each order. Use Add text for your own words.",
      ),
    ).toBeTruthy();
  });

  it("names the booth for the booth field", () => {
    const booth = {
      ...defaultStickerTemplate,
      elements: [
        {
          ...defaultStickerTemplate.elements[0],
          field: "booth_name" as const,
        },
      ],
    };
    render(<StickerDesigner initialTemplate={booth} />);
    expect(
      screen.getByText(/Filled from the booth or location\./),
    ).toBeTruthy();
  });

  it("is hidden for custom text", () => {
    render(<StickerDesigner initialTemplate={template} />);
    fireEvent.click(canvasText());
    expect(screen.queryByText(/Filled from each order/)).toBeNull();
  });
});

describe("editing details", () => {
  it("edits with the editor in fixed black on white and hides the face", () => {
    const light = {
      ...template,
      elements: [
        ...defaultStickerTemplate.elements,
        { ...textElement(textId, "Hello"), color: "#ffffff", fill: "none" },
      ],
    };
    render(<StickerDesigner initialTemplate={light} />);
    expect(canvasText().style.textShadow).not.toBe("");
    fireEvent.doubleClick(canvasText());
    expect(editor().style.color).toBe("black");
    expect(editor().style.backgroundColor).toBe("white");
    expect(canvasText().textContent).toBe("");
  });

  it("gives light text a halo only without a dark fill and in true colour", () => {
    render(<StickerDesigner initialTemplate={template} />);
    expect(canvasText().style.textShadow).toBe("");
  });

  it("starts editing on Enter and F2, and returns focus after Enter and Escape but not blur", async () => {
    render(<StickerDesigner initialTemplate={template} />);
    fireEvent.keyDown(canvasText(), { key: "Enter" });
    expect(editor()).toBeTruthy();
    fireEvent.keyDown(editor(), { key: "Escape" });
    await vi.waitFor(() => expect(document.activeElement).toBe(canvasText()));
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(canvasText(), { key: "F2" });
    expect(editor()).toBeTruthy();
    fireEvent.blur(editor());
    await new Promise((r) => requestAnimationFrame(r));
    expect(document.activeElement).not.toBe(canvasText());
  });

  it("does not start editing on Enter for order fields", () => {
    render(<StickerDesigner initialTemplate={template} />);
    const field = document.querySelector<HTMLElement>(
      `[data-element-id="${defaultStickerTemplate.elements[0].id}"]`,
    )!;
    fireEvent.keyDown(field, { key: "Enter" });
    expect(screen.queryByLabelText("Edit text on the sticker")).toBeNull();
  });

  it("opens the new box for editing from the Layers card Text item", async () => {
    render(<StickerDesigner initialTemplate={defaultStickerTemplate} />);
    const add = screen.getByRole("button", { name: "Add field" });
    add.focus();
    fireEvent.keyDown(add, { key: "Enter" });
    const item = await screen.findByRole("menuitem", { name: "Text" });
    fireEvent.click(item);
    expect(editor()).toBeTruthy();
  });
});
