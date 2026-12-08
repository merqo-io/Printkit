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
import {
  defaultStickerTemplate,
  MAX_CUSTOM_TEXTS,
} from "@/lib/sticker-template";
import { elementName } from "./element-name";
import { StickerDesigner } from "./sticker-designer";

const names = defaultStickerTemplate.elements.map(elementName);
const front = [...names].reverse();

const layers = () =>
  within(screen.getByRole("list", { name: "Layers" })).getAllByRole("listitem");
const layerNames = () =>
  layers().map((row) => within(row).getAllByRole("button")[0].textContent);
const undo = () => screen.getByRole("button", { name: "Undo" });

describe("layers panel", () => {
  it("lists the front layer first and replaces the Fields chips", () => {
    render(<StickerDesigner />);
    expect(layerNames()).toEqual(front);
    expect(screen.queryByRole("heading", { name: "Fields" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Layers" })).toBeVisible();
    expect(screen.getByRole("list", { name: "Layers" }).className).toMatch(
      /overflow-y-auto/,
    );
  });

  it("selects the element on the canvas from a row", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Item name" }));
    expect(screen.getByRole("button", { name: "Item name" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("button", { name: "Select Item name" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("hides an element from the canvas, dims the row, and undoes", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Hide Item name" }));
    expect(
      screen.queryByRole("button", { name: "Select Item name" }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Item name" }).className).toMatch(
      /opacity-50/,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show Item name" }));
    expect(
      screen.getByRole("button", { name: "Select Item name" }),
    ).toBeInTheDocument();
    fireEvent.click(undo());
    expect(
      screen.queryByRole("button", { name: "Select Item name" }),
    ).toBeNull();
  });

  it("blocks dragging, resizing, keys and the edit inputs while locked, but still selects", () => {
    render(<StickerDesigner />);
    const canvas = document.querySelector("[data-sticker-canvas]");
    if (!(canvas instanceof HTMLElement)) throw new Error("no canvas");
    canvas.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;
    fireEvent.click(screen.getByRole("button", { name: "Lock Order number" }));
    fireEvent.click(screen.getByRole("button", { name: "Order number" }));
    const left = screen.getByLabelText("Left (mm)");
    expect(left).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bold" })).toBeDisabled();
    const before = (left as HTMLInputElement).value;
    const element = screen.getByRole("button", { name: "Select Order number" });
    element.setPointerCapture = vi.fn();
    fireEvent.pointerDown(element, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(element, { clientX: 40, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(element, { pointerId: 1 });
    fireEvent.keyDown(element, { key: "ArrowRight" });
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(Number(before));
    expect(document.querySelector("[data-resize-handle]")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Unlock Order number" }),
    );
    expect(screen.getByLabelText("Left (mm)")).toBeEnabled();
    expect(document.querySelector("[data-resize-handle]")).not.toBeNull();
  });

  it("reorders with the forward and backward buttons, one Undo step each", () => {
    render(<StickerDesigner />);
    const second = front[1];
    fireEvent.click(
      screen.getByRole("button", { name: `Bring ${second} forward` }),
    );
    expect(layerNames().slice(0, 2)).toEqual([second, front[0]]);
    fireEvent.click(
      screen.getByRole("button", { name: `Send ${second} backward` }),
    );
    expect(layerNames()).toEqual(front);
    fireEvent.click(undo());
    expect(layerNames().slice(0, 2)).toEqual([second, front[0]]);
    fireEvent.click(undo());
    expect(layerNames()).toEqual(front);
    expect(
      screen.getByRole("button", { name: `Bring ${front[0]} forward` }),
    ).toBeDisabled();
  });

  it("reorders with Alt+Arrow on a row and by dragging, each one Undo step", () => {
    render(<StickerDesigner />);
    const last = front[front.length - 1];
    const row = () => screen.getByRole("button", { name: last });
    fireEvent.keyDown(row(), { key: "ArrowUp", altKey: true });
    expect(layerNames()[front.length - 2]).toBe(last);
    fireEvent.click(undo());
    expect(layerNames()).toEqual(front);

    const items = layers();
    fireEvent.dragStart(items[items.length - 1]);
    fireEvent.dragOver(items[0]);
    fireEvent.drop(items[0]);
    expect(layerNames()[0]).toBe(last);
    fireEvent.click(undo());
    expect(layerNames()).toEqual(front);
    expect(undo()).toBeDisabled();
  });

  it("adds custom text, edits its content with a counter, and caps it", () => {
    render(<StickerDesigner />);
    const add = screen.getByRole("button", { name: "+ Text" });
    fireEvent.click(add);
    expect(layerNames()[0]).toBe("TextText");
    const content = screen.getByLabelText("Text content");
    expect(content).toHaveValue("Text");
    expect(screen.getByText("4/80")).toBeVisible();
    fireEvent.change(content, { target: { value: "Thanks!" } });
    expect(screen.getByText("7/80")).toBeVisible();
    expect(
      screen.getByRole("button", { name: /^Select Text/ }),
    ).toHaveTextContent("Thanks!");
    fireEvent.change(content, { target: { value: "" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 1/i);
    expect(
      screen.getByRole("button", { name: /^Select Text/ }),
    ).toHaveTextContent("Thanks!");
    for (let i = 1; i < MAX_CUSTOM_TEXTS; i++) fireEvent.click(add);
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription(/at most 5/i);
  });

  it("removes a layer from its row and undoes it", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Item name" }));
    expect(layerNames()).not.toContain("Item name");
    fireEvent.click(undo());
    expect(layerNames()).toEqual(front);
  });
});
