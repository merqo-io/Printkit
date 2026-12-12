// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultStickerTemplate } from "@/lib/sticker-template";
import { DesignerToolbar } from "./designer-toolbar";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

function toolbar() {
  const noop = () => {};
  return (
    <DesignerToolbar
      template={defaultStickerTemplate}
      onResize={noop}
      canSave
      saving={false}
      rendering={false}
      printing={false}
      printDisabled={false}
      printBlocker=""
      canUndo
      onUndo={noop}
      onReset={noop}
      onSave={noop}
      onRender={noop}
      onPrint={noop}
      printPreview={false}
      onTogglePrintPreview={noop}
      onAddText={noop}
    />
  );
}

describe("designer toolbar layout", () => {
  it("keeps accessible names and tooltips on the icon-only buttons", () => {
    render(toolbar());
    const preview = screen.getByRole("button", {
      name: "Render print preview",
    });
    expect(preview.getAttribute("title")).toBe("Preview the printed label");
    expect(preview.querySelector("span")?.className).toContain(
      "max-sm:sr-only",
    );
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  });

  it("holds editing actions only: no Logo, printer status or booth name", () => {
    render(toolbar());
    expect(screen.queryByRole("button", { name: /logo/i })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByTestId("booth-name")).toBeNull();
  });

  it("orders size, then history, then Preview and Print test, with Save last", () => {
    render(toolbar());
    const bar = screen.getByRole("toolbar");
    const [size, actions] = Array.from(bar.children);
    expect(bar.children).toHaveLength(2);
    expect(size.querySelectorAll("input")).toHaveLength(2);
    const names = Array.from(actions.querySelectorAll("button")).map((button) =>
      button.getAttribute("aria-label"),
    );
    expect(names).toEqual([
      "Undo",
      "Reset preview",
      null,
      "Show as printed",
      "Render print preview",
      "Print test label",
      "Save design",
    ]);
  });

  it("pins Save to the right end", () => {
    render(toolbar());
    expect(
      screen.getByRole("button", { name: "Save design" }).className,
    ).toContain("ml-auto");
  });

  it("wraps instead of clipping, with no overflow-hidden anywhere", () => {
    render(toolbar());
    const bar = screen.getByRole("toolbar");
    expect(bar.className).toContain("sm:flex-wrap");
    expect(bar.className).toContain("flex-col");
    expect(bar.children[1].className).toContain("sm:basis-96");
    expect(bar.children[1].className).toContain("flex-wrap");
    expect(bar.children[1].className).not.toContain("min-w-max");
    expect(bar.innerHTML).not.toContain("overflow-hidden");
  });
});
