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
      booths={[]}
      canSave
      saving={false}
      rendering={false}
      printing={false}
      printDisabled={false}
      printBlocker=""
      printerOffline={false}
      hasPrinter
      canUndo
      onUndo={noop}
      onReset={noop}
      onSave={noop}
      onRender={noop}
      onPrint={noop}
      hasLogo={false}
      uploading={false}
      canRemoveLogo={false}
      onLogoFile={noop}
      onRemoveLogo={noop}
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
    expect(screen.getByRole("button", { name: "Upload logo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
  });

  it("pins Save last, after Print test", () => {
    render(toolbar());
    const buttons = screen.getAllByRole("button");
    const save = screen.getByRole("button", { name: "Save design" });
    const print = screen.getByRole("button", { name: "Print test label" });
    expect(save.className).toContain("ml-auto");
    expect(buttons.indexOf(save)).toBeGreaterThan(buttons.indexOf(print));
    expect(buttons.indexOf(save)).toBe(buttons.length - 1);
  });

  it("renders one printer status region", () => {
    render(toolbar());
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
