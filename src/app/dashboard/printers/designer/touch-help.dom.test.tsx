// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Lock } from "lucide-react";
import { defaultStickerTemplate } from "@/lib/sticker-template";
import { HistoryButtons } from "./history-buttons";
import { StickerDesigner } from "./sticker-designer";
import { ToolButton } from "./tool-button";

describe("help reachable without hover", () => {
  it("writes each history button's name in the DOM and describes it to assistive tech", () => {
    render(<HistoryButtons canUndo onUndo={vi.fn()} onReset={vi.fn()} />);
    const undo = screen.getByRole("button", { name: "Undo" });
    expect(undo).toHaveTextContent("Undo");
    expect(undo).toHaveAccessibleDescription("Undo the last change (Ctrl+Z)");
    const reset = screen.getByRole("button", { name: "Reset preview" });
    expect(reset).toHaveTextContent("Reset");
    expect(reset).toHaveAccessibleDescription("Reset to the starting design");
  });

  it("shows why a blocked tool button does nothing when it is tapped", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <ToolButton
        label="Delete Order number"
        icon={Lock}
        blockedReason="Unlock to delete"
        onClick={onClick}
      />,
    );
    const button = screen.getByRole("button", { name: "Delete Order number" });
    expect(button.nextElementSibling).toHaveClass("sr-only");
    await user.pointer({ keys: "[TouchA]", target: button });
    expect(onClick).not.toHaveBeenCalled();
    expect(button.nextElementSibling).not.toHaveClass("sr-only");
    expect(button.nextElementSibling).toHaveTextContent("Unlock to delete");
  });

  it("hides the reason again when the button loses focus", async () => {
    const user = userEvent.setup();
    render(
      <ToolButton
        label="Delete Order number"
        icon={Lock}
        blockedReason="Unlock to delete"
        onClick={vi.fn()}
      />,
    );
    const button = screen.getByRole("button", { name: "Delete Order number" });
    await user.pointer({ keys: "[TouchA]", target: button });
    expect(button.nextElementSibling).not.toHaveClass("sr-only");
    await user.pointer({ keys: "[TouchA]", target: document.body });
    expect(button.nextElementSibling).toHaveClass("sr-only");
  });

  it("hides a tapped reason when the reason changes", async () => {
    const user = userEvent.setup();
    const props = {
      label: "Delete Order number",
      icon: Lock,
      onClick: vi.fn(),
    };
    const { rerender } = render(
      <ToolButton {...props} blockedReason="Unlock to delete" />,
    );
    const button = screen.getByRole("button", { name: "Delete Order number" });
    await user.pointer({ keys: "[TouchA]", target: button });
    expect(button.nextElementSibling).not.toHaveClass("sr-only");
    rerender(<ToolButton {...props} blockedReason="Select a layer first" />);
    expect(button.nextElementSibling).toHaveClass("sr-only");
    expect(button.nextElementSibling).toHaveTextContent("Select a layer first");
  });

  it("opens the layers help on tap", async () => {
    const user = userEvent.setup();
    render(<StickerDesigner initialTemplate={defaultStickerTemplate} />);
    const help = screen.getByRole("button", { name: "About layers" });
    await user.pointer({ keys: "[TouchA]", target: help });
    expect(
      await screen.findAllByText(/Select a layer, then drag it/),
    ).not.toHaveLength(0);
  });
});
