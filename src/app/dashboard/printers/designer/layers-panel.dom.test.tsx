// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
import { LAYERS_OPEN_KEY } from "./layers-card";
import { LayersPanel } from "./layers-panel";
import { StickerDesigner } from "./sticker-designer";

const names = defaultStickerTemplate.elements.map(elementName);
const front = [...names].reverse();

const layers = () =>
  within(screen.getByRole("list", { name: "Layers" })).getAllByRole("listitem");
const layerNames = () =>
  layers().map((row) => row.querySelector(".sr-only")?.textContent);
const openAdd = () => {
  const trigger = screen.getByRole("button", { name: "Add field" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
};
const addItem = async (name: string | RegExp) => {
  openAdd();
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const undo = () => screen.getByRole("button", { name: "Undo" });

describe("layers panel", () => {
  it("lists the front layer first and replaces the Fields chips", () => {
    render(<StickerDesigner />);
    expect(layerNames()).toEqual(front);
    expect(screen.queryByRole("heading", { name: "Fields" })).toBeNull();
    expect(screen.getByRole("heading", { name: /^Layers/ })).toBeVisible();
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
    expect(
      screen.getByRole("button", { name: "Item name (hidden)" }).className,
    ).toMatch(/opacity-50/);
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
    fireEvent.click(
      screen.getByRole("button", { name: "Order number (locked)" }),
    );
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

  it("reorders with Alt+Arrow on a row and by dragging, each one Undo step", async () => {
    render(<StickerDesigner />);
    const last = front[front.length - 1];
    const row = () => screen.getByRole("button", { name: last });
    fireEvent.keyDown(row(), { key: "ArrowUp", altKey: true });
    expect(layerNames()[front.length - 2]).toBe(last);
    await waitFor(() => expect(row()).toHaveFocus());
    fireEvent.click(undo());
    expect(layerNames()).toEqual(front);
  });

  describe("pointer drag", () => {
    // Rows are 30px tall and stacked from y=0.
    function layout() {
      layers().forEach((row, i) => {
        row.getBoundingClientRect = () =>
          ({ top: i * 30, bottom: i * 30 + 30, height: 30 }) as DOMRect;
      });
      const list = screen.getByRole("list", { name: "Layers" });
      list.getBoundingClientRect = () =>
        ({ top: 0, bottom: 1000, height: 1000 }) as DOMRect;
    }
    const rowOf = (name: string) =>
      layers().find(
        (row) => row.querySelector(".sr-only")?.textContent === name,
      )!;
    const lastRow = () => front[front.length - 1];
    function press(name: string, y: number, pointerType = "mouse") {
      layout();
      const row = rowOf(name);
      fireEvent.pointerDown(row, {
        clientX: 10,
        clientY: y,
        pointerId: 1,
        pointerType,
        button: 0,
      });
      return row;
    }
    const lowest = front.length * 30 - 15;

    it("reorders on drop, rows slide to open a gap, one Undo step", () => {
      render(<StickerDesigner />);
      const row = press(lastRow(), lowest);
      fireEvent.pointerMove(row, { clientX: 10, clientY: 2, pointerId: 1 });
      expect(row.style.transform).toMatch(/translateY\(-/);
      expect(layers()[0].style.transform).toMatch(/translateY\(34px\)/);
      fireEvent.pointerUp(row, { clientY: 2, pointerId: 1 });
      expect(layers()[0].style.transform).toBe("");
      expect(layerNames()[0]).toBe(lastRow());
      fireEvent.click(undo());
      expect(layerNames()).toEqual(front);
      expect(undo()).toBeDisabled();
    });

    it("drops below the last row", () => {
      render(<StickerDesigner />);
      const row = press(front[0], 5);
      fireEvent.pointerMove(row, { clientX: 10, clientY: 999, pointerId: 1 });
      fireEvent.pointerUp(row, { clientY: 999, pointerId: 1 });
      expect(layerNames()[front.length - 1]).toBe(front[0]);
    });

    it("cancels on Escape and adds no Undo entry", () => {
      render(<StickerDesigner />);
      const row = press(lastRow(), lowest);
      fireEvent.pointerMove(row, { clientX: 10, clientY: 2, pointerId: 1 });
      fireEvent.keyDown(window, { key: "Escape" });
      expect(row.style.transform).toBe("");
      fireEvent.pointerUp(row, { clientY: 2, pointerId: 1 });
      expect(layerNames()).toEqual(front);
      expect(undo()).toBeDisabled();
    });

    it("makes no Undo entry when dropped in place", () => {
      render(<StickerDesigner />);
      const row = press(front[1], 45);
      fireEvent.pointerMove(row, { clientX: 10, clientY: 50, pointerId: 1 });
      fireEvent.pointerUp(row, { clientY: 50, pointerId: 1 });
      expect(layerNames()).toEqual(front);
      expect(undo()).toBeDisabled();
    });

    it("selects on a plain click without reordering", () => {
      render(<StickerDesigner />);
      const row = press("Item name", 45);
      fireEvent.pointerMove(row, { clientX: 11, clientY: 47, pointerId: 1 });
      fireEvent.pointerUp(row, { clientY: 47, pointerId: 1 });
      fireEvent.click(screen.getByRole("button", { name: "Item name" }));
      expect(screen.getByRole("button", { name: "Item name" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(layerNames()).toEqual(front);
      expect(undo()).toBeDisabled();
    });

    it("does not start a drag from the eye or lock buttons", () => {
      render(<StickerDesigner />);
      layout();
      const eye = screen.getByRole("button", { name: "Hide Item name" });
      fireEvent.pointerDown(eye, { clientY: 45, pointerId: 1, button: 0 });
      fireEvent.pointerMove(rowOf("Item name"), {
        clientX: 10,
        clientY: 200,
        pointerId: 1,
      });
      fireEvent.pointerUp(rowOf("Item name"), { clientY: 200, pointerId: 1 });
      expect(layerNames()).toEqual(front);
      fireEvent.click(eye);
      expect(
        screen.getByRole("button", { name: "Show Item name" }),
      ).toBeInTheDocument();
    });

    it("starts a touch drag only after a long-press", () => {
      vi.useFakeTimers();
      try {
        render(<StickerDesigner />);
        const swipe = press(lastRow(), lowest, "touch");
        fireEvent.pointerMove(swipe, { clientX: 10, clientY: 2, pointerId: 1 });
        fireEvent.pointerUp(swipe, { clientY: 2, pointerId: 1 });
        expect(layerNames()).toEqual(front);

        const row = press(lastRow(), lowest, "touch");
        act(() => {
          vi.advanceTimersByTime(300);
        });
        fireEvent.pointerMove(row, { clientX: 10, clientY: 2, pointerId: 1 });
        fireEvent.pointerUp(row, { clientY: 2, pointerId: 1 });
        expect(layerNames()[0]).toBe(lastRow());
      } finally {
        vi.useRealTimers();
      }
    });

    it("auto-scrolls the list when the pointer is held near its edge", () => {
      vi.useFakeTimers();
      try {
        render(<StickerDesigner />);
        const row = press(front[0], 5);
        const list = screen.getByRole("list", { name: "Layers" });
        list.getBoundingClientRect = () =>
          ({ top: 0, bottom: 150, height: 150 }) as DOMRect;
        fireEvent.pointerMove(row, { clientX: 10, clientY: 140, pointerId: 1 });
        act(() => {
          vi.advanceTimersByTime(100);
        });
        expect(list.scrollTop).toBeGreaterThan(0);
        fireEvent.keyDown(window, { key: "Escape" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("lets the next click work after a drag ends in pointercancel", () => {
      render(<StickerDesigner />);
      const row = press(lastRow(), lowest);
      fireEvent.pointerMove(row, { clientX: 10, clientY: 2, pointerId: 1 });
      fireEvent.pointerCancel(row, { pointerId: 1 });
      fireEvent.click(screen.getByRole("button", { name: "Hide Item name" }));
      expect(
        screen.getByRole("button", { name: "Show Item name" }),
      ).toBeInTheDocument();
    });

    it("swallows the click that follows a real drop", () => {
      render(<StickerDesigner />);
      const row = press("Item name", 45);
      fireEvent.pointerMove(row, { clientX: 10, clientY: 140, pointerId: 1 });
      fireEvent.pointerUp(row, { clientY: 140, pointerId: 1 });
      fireEvent.click(screen.getByRole("button", { name: "Item name" }));
      expect(screen.getByRole("button", { name: "Item name" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    });

    it("selects from a click on the row padding", () => {
      render(<StickerDesigner />);
      fireEvent.click(rowOf("Item name"));
      expect(screen.getByRole("button", { name: "Item name" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("ignores a second press while a drag is active", () => {
      render(<StickerDesigner />);
      const row = press(lastRow(), lowest);
      fireEvent.pointerMove(row, { clientX: 10, clientY: 2, pointerId: 1 });
      fireEvent.pointerDown(rowOf(front[0]), {
        clientY: 5,
        pointerId: 2,
        button: 0,
      });
      fireEvent.pointerUp(row, { clientY: 2, pointerId: 1 });
      expect(layerNames()[0]).toBe(lastRow());
    });

    it("does not move when the layers change mid-drag", () => {
      const onMove = vi.fn();
      const props = {
        selectedId: "",
        onSelect: vi.fn(),
        onToggle: vi.fn(),
        onMove,
        onRemove: vi.fn(),
      };
      const { rerender } = render(
        <LayersPanel elements={defaultStickerTemplate.elements} {...props} />,
      );
      const row = press(lastRow(), lowest);
      fireEvent.pointerMove(row, { clientX: 10, clientY: 2, pointerId: 1 });
      rerender(
        <LayersPanel
          elements={defaultStickerTemplate.elements.slice(0, -1)}
          {...props}
        />,
      );
      fireEvent.pointerUp(row, { clientY: 2, pointerId: 1 });
      expect(onMove).not.toHaveBeenCalled();
    });

    it("describes the reorder shortcut on each row", () => {
      render(<StickerDesigner />);
      expect(
        screen.getByRole("button", { name: front[0] }),
      ).toHaveAccessibleDescription("Drag, or press Alt+Up/Down");
    });
  });

  it("adds custom text, edits its content with a counter, and caps it", async () => {
    render(<StickerDesigner />);
    await addItem("Text");
    fireEvent.keyDown(screen.getByLabelText("Edit text on the sticker"), {
      key: "Escape",
    });
    expect(layerNames()[0]).toBe('Text "Text"');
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
    for (let i = 1; i < MAX_CUSTOM_TEXTS; i++) await addItem("Text");
    openAdd();
    const add = await screen.findByRole("menuitem", { name: /^Text/ });
    expect(add).toHaveAttribute("data-disabled");
    expect(add).toHaveTextContent(/at most 5/i);
    // Several full-designer re-renders per edit outlast the 10s default on a loaded machine (measured alone: 5.7s here, 8.8s on staging).
  }, 60_000);

  it("removes a layer from its row and undoes it", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Item name" }));
    expect(layerNames()).not.toContain("Item name");
    fireEvent.click(undo());
    expect(layerNames()).toEqual(front);
  });

  it("labels custom text rows by their content and truncates long text", async () => {
    render(<StickerDesigner />);
    await addItem("Text");
    fireEvent.change(screen.getByLabelText("Text content"), {
      target: { value: "Thank you for your order today" },
    });
    const label = 'Text "Thank you for your o..."';
    for (const verb of ["Hide", "Lock", "Remove"])
      expect(
        screen.getByRole("button", { name: `${verb} ${label}` }),
      ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: `Bring ${label} forward` }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: `Send ${label} backward` }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
  });

  it("announces hidden and locked state on the row", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Hide Item name" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock Item name" }));
    expect(
      screen.getByRole("button", { name: "Item name (hidden) (locked)" }),
    ).toBeInTheDocument();
  });

  it("makes each toggle, move and delete exactly one Undo step", () => {
    render(<StickerDesigner />);
    const steps = [
      "Hide Item name",
      "Lock Item name",
      `Bring ${front[1]} forward`,
      "Remove Customer name",
    ];
    for (const name of steps)
      fireEvent.click(screen.getByRole("button", { name }));
    for (let i = 0; i < steps.length; i++) {
      expect(undo()).toBeEnabled();
      fireEvent.click(undo());
    }
    expect(undo()).toBeDisabled();
    expect(layerNames()).toEqual(front);
  });

  it("does not delete a locked layer from the row, the panel or the keyboard", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Lock Item name" }));
    const remove = screen.getByRole("button", { name: "Remove Item name" });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAttribute("title", "Unlock to delete");
    fireEvent.click(screen.getByRole("button", { name: "Item name (locked)" }));
    expect(
      screen.getByRole("button", { name: "Remove field" }),
    ).toHaveAttribute("aria-disabled", "true");
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Select Item name" }),
      {
        key: "Delete",
      },
    );
    expect(layerNames()).toContain("Item name (locked)");
    fireEvent.click(screen.getByRole("button", { name: "Unlock Item name" }));
    expect(
      screen.getByRole("button", { name: "Remove Item name" }),
    ).toBeEnabled();
  });

  it("notes a selected hidden layer and warns when every layer is hidden", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Hide Item name" }));
    fireEvent.click(screen.getByRole("button", { name: "Item name (hidden)" }));
    expect(screen.getByText("Hidden, not printed.")).toBeVisible();
    expect(screen.queryByText(/will print blank/)).toBeNull();
    for (const name of names)
      if (name !== "Item name")
        fireEvent.click(screen.getByRole("button", { name: `Hide ${name}` }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "All layers are hidden; the label will print blank.",
    );
    expect(document.querySelector("[data-element-id]")).toBeNull();
  });
  describe("Layers card", () => {
    beforeEach(() => window.localStorage.clear());

    it("adds text and a field from the Add menu", async () => {
      render(<StickerDesigner />);
      await addItem("Text");
      expect(layerNames()[0]).toBe('Text "Text"');
      await addItem("Booth name");
      expect(layerNames()[0]).toBe("Booth name");
      expect(screen.queryByRole("heading", { name: "Add field" })).toBeNull();
    });

    it("collapses, remembers the choice and still adds while collapsed", async () => {
      const { unmount } = render(<StickerDesigner />);
      const toggle = screen.getByRole("button", { name: /^Layers \(\d+\)/ });
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("list", { name: "Layers" })).toBeNull();
      expect(window.localStorage.getItem(LAYERS_OPEN_KEY)).toBe("0");
      await addItem("Text");
      expect(toggle).toHaveTextContent(`Layers (${names.length + 1})`);
      unmount();
      render(<StickerDesigner />);
      expect(
        screen.getByRole("button", { name: /^Layers \(\d+\)/ }),
      ).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(screen.getByRole("button", { name: /^Layers \(\d+\)/ }));
      expect(screen.getByRole("list", { name: "Layers" })).toBeVisible();
    });
  });

  describe("More menu", () => {
    const setup = (elements = defaultStickerTemplate.elements) => {
      const props = {
        selectedId: "",
        onSelect: vi.fn(),
        onToggle: vi.fn(),
        onMove: vi.fn(),
        onRemove: vi.fn(),
      };
      render(<LayersPanel elements={elements} {...props} />);
      return props;
    };
    const open = (name: string) => {
      const trigger = screen.getByRole("button", {
        name: `More actions for ${name}`,
      });
      trigger.focus();
      fireEvent.keyDown(trigger, { key: "Enter" });
    };

    it("moves a layer from the menu without selecting it", async () => {
      const props = setup();
      open(front[1]);
      fireEvent.click(
        await screen.findByRole("menuitem", { name: /Bring forward/ }),
      );
      const index = defaultStickerTemplate.elements.length - 2;
      expect(props.onMove).toHaveBeenCalledWith(
        defaultStickerTemplate.elements[index].id,
        index + 1,
      );
      expect(props.onSelect).not.toHaveBeenCalled();
    });

    it("sends backward and removes from the menu", async () => {
      const props = setup();
      open(front[0]);
      fireEvent.click(
        await screen.findByRole("menuitem", { name: /Send backward/ }),
      );
      expect(props.onMove).toHaveBeenCalledTimes(1);
      open(front[0]);
      fireEvent.click(await screen.findByRole("menuitem", { name: /Remove/ }));
      expect(props.onRemove).toHaveBeenCalledTimes(1);
    });

    it("disables forward at the front and Remove with a reason when locked", async () => {
      const elements = defaultStickerTemplate.elements.map((element, i, all) =>
        i === all.length - 1 ? { ...element, locked: true } : element,
      );
      const props = setup(elements);
      open(front[0]);
      const forward = await screen.findByRole("menuitem", {
        name: /Bring forward/,
      });
      expect(forward).toHaveAttribute("data-disabled");
      const remove = screen.getByRole("menuitem", {
        name: /^Remove.*Unlock to delete/,
      });
      expect(remove).toHaveAttribute("data-disabled");
      fireEvent.click(remove);
      expect(props.onRemove).not.toHaveBeenCalled();
    });

    it("keeps the visibility and lock toggles in the row", () => {
      const props = setup();
      fireEvent.click(screen.getByRole("button", { name: `Hide ${front[0]}` }));
      expect(props.onToggle).toHaveBeenCalledWith(expect.any(String), "hidden");
      fireEvent.click(screen.getByRole("button", { name: `Lock ${front[0]}` }));
      expect(props.onToggle).toHaveBeenCalledWith(expect.any(String), "locked");
    });
  });
});
