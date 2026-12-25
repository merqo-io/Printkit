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
import userEvent from "@testing-library/user-event";
const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  upload: vi.fn(),
  removeLogo: vi.fn(),
  testPrint: vi.fn(),
}));
const { save, upload, removeLogo, testPrint } = mocks;
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../actions", () => ({ sendTestPrint: mocks.testPrint }));
vi.mock("./actions", () => ({
  saveStickerDesign: mocks.save,
  uploadStickerLogo: mocks.upload,
  removeStickerLogo: mocks.removeLogo,
}));
import { portraitStickerTemplate } from "@/test/fixtures/portrait-sticker-template";
import { StickerDesigner } from "./sticker-designer";
import { BoothSwitcher } from "./booth-switcher";

const typeWidth = (value: string) => {
  const field = screen.getByLabelText("Width (mm)");
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const blocksReload = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
const openAdd = () => {
  const trigger = screen.getByRole("button", { name: "Add field" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
};
const addItem = async (name: string | RegExp) => {
  openAdd();
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};

describe("sticker designer prototype", () => {
  beforeEach(() => {
    save.mockReset();
    removeLogo.mockReset().mockResolvedValue({ ok: true, kept: false });
    router.refresh.mockReset();
    testPrint.mockReset();
  });
  it("shows the actual dimensions and sample order fields without claiming to save", () => {
    render(<StickerDesigner />);
    expect(screen.queryByText(/does not use them yet/i)).toBeNull();
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(40);
    expect(screen.getByLabelText("Length (mm)")).toHaveValue(60);
    expect(
      screen.getByRole("button", { name: "Select Drink options" }),
    ).toHaveTextContent("Normal sugar");
  });
  it("starts a booth with no saved design at the paired printer's label size, and Reset returns to it", () => {
    render(
      <StickerDesigner
        printer={{
          model: "FP-N20W",
          connector: "cloud_poll",
          labelWidthMm: 50,
          labelHeightMm: 30,
        }}
      />,
    );
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(50);
    expect(screen.getByLabelText("Length (mm)")).toHaveValue(30);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Width (mm)"), {
      target: { value: "60" },
    });
    fireEvent.blur(screen.getByLabelText("Width (mm)"));
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(60);
    fireEvent.click(screen.getByRole("button", { name: "Reset preview" }));
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(50);
    expect(screen.getByLabelText("Length (mm)")).toHaveValue(30);
  });
  it("never shows a printer-size notice, whatever the printer label is", () => {
    render(
      <StickerDesigner
        initialTemplate={portraitStickerTemplate}
        printer={{
          model: "FP-N20W",
          connector: "cloud_poll",
          labelWidthMm: 50,
          labelHeightMm: 30,
        }}
      />,
    );
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.queryByText(/Printer label is/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Match/ })).toBeNull();
  });
  it("shrinks below the field extents without an error when a printer is paired", () => {
    render(
      <StickerDesigner
        initialTemplate={portraitStickerTemplate}
        printer={{
          model: "FP-N20W",
          connector: "cloud_poll",
          labelWidthMm: 50,
          labelHeightMm: 30,
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Width (mm)"), {
      target: { value: "20" },
    });
    fireEvent.blur(screen.getByLabelText("Width (mm)"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(20);
  });
  it("lets a vendor select a field and use accessible numeric position controls", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Drink options" }));
    fireEvent.change(screen.getByLabelText("Left (mm)"), {
      target: { value: "4" },
    });
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(4);
  });
  it("moves a focused element with the arrow keys and clamps to the label", () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    const element = screen.getByRole("button", { name: "Select Order number" });
    expect(element).toHaveAccessibleDescription(/arrow keys/i);
    element.focus();
    fireEvent.keyDown(element, { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "Order number" }));
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(4);
    fireEvent.keyDown(element, { key: "ArrowDown", shiftKey: true });
    expect(screen.getByLabelText("Top (mm)")).toHaveValue(13);
    fireEvent.keyDown(element, { key: "ArrowRight", shiftKey: true });
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(14);
    fireEvent.keyDown(element, { key: "ArrowLeft", shiftKey: true });
    fireEvent.keyDown(element, { key: "ArrowLeft", shiftKey: true });
    expect(screen.getByLabelText("Left (mm)")).toHaveValue(2);
    fireEvent.keyDown(element, { key: "ArrowUp", shiftKey: true });
    fireEvent.keyDown(element, { key: "ArrowUp", shiftKey: true });
    expect(screen.getByLabelText("Top (mm)")).toHaveValue(2);
  });
  it("shrinks a size past the field extents, keeps fields inside, and undoes in one step", () => {
    render(<StickerDesigner />);
    const width = screen.getByLabelText("Width (mm)");
    const left = () => screen.getByLabelText("Left (mm)");
    const before = (left() as HTMLInputElement).value;
    fireEvent.click(
      screen.getByRole("button", { name: "Select Order number" }),
    );
    fireEvent.change(width, { target: { value: "20" } });
    fireEvent.blur(width);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(20);
    const x = Number((left() as HTMLInputElement).value);
    expect(x).toBeGreaterThanOrEqual(2);
    expect(x).toBeLessThanOrEqual(18);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(40);
    expect((left() as HTMLInputElement).value).toBe(before);
  });
  it("folds one canvas drag into a single Undo entry", () => {
    render(<StickerDesigner />);
    const canvas = document.querySelector("[data-sticker-canvas]");
    if (!(canvas instanceof HTMLElement)) throw new Error("no canvas");
    canvas.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;
    const element = screen.getByRole("button", { name: "Select Order number" });
    element.setPointerCapture = vi.fn();
    const left = () => screen.getByLabelText("Left (mm)");
    const before = (left() as HTMLInputElement).value;
    fireEvent.pointerDown(element, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(element, { clientX: 10, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(element, { clientX: 20, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(element, { clientX: 30, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(element, { pointerId: 1 });
    expect((left() as HTMLInputElement).value).not.toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect((left() as HTMLInputElement).value).toBe(before);
  });
  it("shows the print blocker as visible text", () => {
    render(
      <StickerDesigner
        locationId="loc-1"
        printer={{ offline: true } as never}
      />,
    );
    expect(screen.getByTestId("print-blocker")).toHaveTextContent(
      /printer is offline/i,
    );
  });
  it("rejects a size outside the allowed range with a clear message, and can reset the preview", () => {
    render(<StickerDesigner />);
    fireEvent.change(screen.getByLabelText("Width (mm)"), {
      target: { value: "10" },
    });
    fireEvent.blur(screen.getByLabelText("Width (mm)"));
    expect(screen.getByRole("alert")).toHaveTextContent(/20 to 200 mm wide/);
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(40);
    fireEvent.click(screen.getByRole("button", { name: "Reset preview" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("allows typing a new dimension before validating it", () => {
    render(<StickerDesigner />);
    const length = screen.getByLabelText("Length (mm)");
    fireEvent.change(length, { target: { value: "" } });
    fireEvent.change(length, { target: { value: "8" } });
    fireEvent.change(length, { target: { value: "80" } });
    fireEvent.blur(length);
    expect(screen.getByLabelText("Length (mm)")).toHaveValue(80);
    expect(
      screen.getByLabelText(/Sticker preview, 40 by 80/),
    ).toBeInTheDocument();
  });
  it("saves an owned booth design and clears the saved status after an edit", async () => {
    save.mockResolvedValueOnce({ ok: true });
    render(
      <StickerDesigner
        initialTemplate={portraitStickerTemplate}
        locationId="booth"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save design" }));
    const savedNote = await screen.findByText("Design saved for this booth.");
    expect(savedNote).toBeInTheDocument();
    expect(screen.getByRole("toolbar")).not.toContainElement(savedNote);
    expect(save).toHaveBeenCalledWith(
      "booth",
      expect.objectContaining({ widthMm: 40 }),
    );
    fireEvent.change(screen.getByLabelText("Left (mm)"), {
      target: { value: "4" },
    });
    expect(
      screen.queryByText("Design saved for this booth."),
    ).not.toBeInTheDocument();
  });
  it("shows a useful error when rendered sample content overflows", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: "text_overflow" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      render(<StickerDesigner />);
      fireEvent.click(
        screen.getByRole("button", { name: "Render print preview" }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        /Some text does not fit/,
      );
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/sticker-preview",
        expect.objectContaining({ method: "POST" }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("places a new field clear of the existing ones", async () => {
    render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
    // The default layout has no 30 x 6 mm gap, so free the bottom row first.
    fireEvent.click(
      screen.getByRole("button", { name: "Select Customer name" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove field" }));
    await addItem("Customer name");
    const read = (label: string) =>
      Number((screen.getByLabelText(label) as HTMLInputElement).value);
    const [x, y, w, h] = [
      read("Left (mm)"),
      read("Top (mm)"),
      read("Field width (mm)"),
      read("Field height (mm)"),
    ];
    for (const e of portraitStickerTemplate.elements.slice(0, -1)) {
      const apart =
        x >= e.xMm + e.widthMm ||
        e.xMm >= x + w ||
        y >= e.yMm + e.heightMm ||
        e.yMm >= y + h;
      expect(apart).toBe(true);
    }
  });
  it("shows the rendered preview image", async () => {
    const createUrl = vi.fn(() => "blob:preview");
    // jsdom's URL has no blob helpers; patch the real class so `new URL` still works.
    const urlStatics = URL as unknown as Record<string, unknown>;
    const original = {
      createObjectURL: urlStatics.createObjectURL,
      revokeObjectURL: urlStatics.revokeObjectURL,
    };
    urlStatics.createObjectURL = createUrl;
    urlStatics.revokeObjectURL = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue({ ok: true, blob: async () => new Blob(["x"]) }),
    );
    try {
      render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
      fireEvent.click(
        screen.getByRole("button", { name: "Render print preview" }),
      );
      expect(
        await screen.findByAltText("Rendered sample sticker"),
      ).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Left (mm)"), {
        target: { value: "4" },
      });
      expect(screen.queryByAltText("Rendered sample sticker")).toBeNull();
    } finally {
      urlStatics.createObjectURL = original.createObjectURL;
      urlStatics.revokeObjectURL = original.revokeObjectURL;
      vi.unstubAllGlobals();
    }
  });
  describe("print test label", () => {
    const online = {
      model: "Star",
      connector: "cloud_poll",
      labelWidthMm: 40,
      labelHeightMm: 60,
    };
    it("is off with a reason when the booth has no printer", () => {
      render(<StickerDesigner locationId="booth" />);
      expect(
        screen.getByRole("button", { name: "Print test label" }),
      ).toBeDisabled();
      expect(
        screen.getByText(/Add a printer to this booth/),
      ).toBeInTheDocument();
    });
    it("is off with a reason when the printer is offline", () => {
      render(
        <StickerDesigner
          locationId="booth"
          printer={{ ...online, offline: true }}
        />,
      );
      expect(
        screen.getByRole("button", { name: "Print test label" }),
      ).toBeDisabled();
      expect(screen.getByText(/printer is offline/)).toBeInTheDocument();
    });
    it("sends without saving when the design is unchanged", async () => {
      testPrint.mockResolvedValueOnce({ ok: true, offline: false });
      render(<StickerDesigner locationId="booth" printer={online} />);
      fireEvent.click(screen.getByRole("button", { name: "Print test label" }));
      expect(await screen.findByText(/Test label sent/)).toBeInTheDocument();
      expect(save).not.toHaveBeenCalled();
      expect(testPrint).toHaveBeenCalledWith("booth");
    });
    it("saves a changed design first, then sends", async () => {
      save.mockResolvedValueOnce({ ok: true });
      testPrint.mockResolvedValueOnce({ ok: true, offline: true });
      render(
        <StickerDesigner
          initialTemplate={portraitStickerTemplate}
          locationId="booth"
          printer={online}
        />,
      );
      fireEvent.change(screen.getByLabelText("Left (mm)"), {
        target: { value: "4" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Print test label" }));
      expect(await screen.findByText(/queued/)).toBeInTheDocument();
      expect(save.mock.invocationCallOrder[0]).toBeLessThan(
        testPrint.mock.invocationCallOrder[0],
      );
    });
    it("does not send when the save fails", async () => {
      save.mockResolvedValueOnce({ ok: false, error: "Save broke" });
      render(
        <StickerDesigner
          initialTemplate={portraitStickerTemplate}
          locationId="booth"
          printer={online}
        />,
      );
      fireEvent.change(screen.getByLabelText("Left (mm)"), {
        target: { value: "4" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Print test label" }));
      expect(await screen.findByText("Save broke")).toBeInTheDocument();
      expect(testPrint).not.toHaveBeenCalled();
    });
    const editLeft = () =>
      fireEvent.change(screen.getByLabelText("Left (mm)"), {
        target: { value: "5" },
      });
    const press = () =>
      fireEvent.click(screen.getByRole("button", { name: "Print test label" }));
    it("saves again when the design changed during the save, then sends", async () => {
      save.mockImplementationOnce(async () => {
        editLeft();
        return { ok: true };
      });
      save.mockResolvedValueOnce({ ok: true });
      testPrint.mockResolvedValueOnce({ ok: true, offline: false });
      render(
        <StickerDesigner
          initialTemplate={portraitStickerTemplate}
          locationId="booth"
          printer={online}
        />,
      );
      fireEvent.change(screen.getByLabelText("Left (mm)"), {
        target: { value: "4" },
      });
      press();
      expect(await screen.findByText(/Test label sent/)).toBeInTheDocument();
      expect(save).toHaveBeenCalledTimes(2);
    });
    it("asks to press again when the design keeps changing during saves", async () => {
      let left = 5;
      save.mockImplementation(async () => {
        left += 1;
        fireEvent.change(screen.getByLabelText("Left (mm)"), {
          target: { value: String(left) },
        });
        return { ok: true };
      });
      render(
        <StickerDesigner
          initialTemplate={portraitStickerTemplate}
          locationId="booth"
          printer={online}
        />,
      );
      editLeft();
      press();
      expect(
        await screen.findByText(
          "Design changed while saving, press Print test label again.",
        ),
      ).toBeInTheDocument();
      expect(testPrint).not.toHaveBeenCalled();
    });
    it("shows a busy printer as a neutral status, not an error", async () => {
      testPrint.mockResolvedValueOnce({
        ok: false,
        error: "A test label was just sent.",
        retryAfterSeconds: 7,
      });
      render(
        <StickerDesigner
          initialTemplate={portraitStickerTemplate}
          locationId="booth"
          printer={online}
        />,
      );
      press();
      expect(
        await screen.findByText("Printer is busy, try again in 7s."),
      ).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
    });
    it("says when the saved design could not be used", async () => {
      testPrint.mockResolvedValueOnce({
        ok: true,
        offline: false,
        designIgnored: true,
      });
      render(
        <StickerDesigner
          initialTemplate={portraitStickerTemplate}
          locationId="booth"
          printer={online}
        />,
      );
      press();
      expect(
        await screen.findByText(/Saved design couldn.t be used/),
      ).toBeInTheDocument();
    });
    it("notes that a Feie printer prints the standard label", () => {
      render(
        <StickerDesigner
          initialTemplate={portraitStickerTemplate}
          locationId="booth"
          printer={{ ...online, connector: "vendor_cloud" }}
        />,
      );
      expect(
        screen.getByText(/prints the standard label; designs apply/),
      ).toBeInTheDocument();
    });
    it("shows the cooldown refusal and a thrown failure", async () => {
      testPrint.mockResolvedValueOnce({ ok: false, error: "Wait a minute" });
      render(
        <StickerDesigner
          initialTemplate={portraitStickerTemplate}
          locationId="booth"
          printer={online}
        />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Print test label" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Wait a minute",
      );
      testPrint.mockRejectedValueOnce(new Error("down"));
      fireEvent.click(screen.getByRole("button", { name: "Print test label" }));
      expect(
        await screen.findByText(/Could not send the test label/),
      ).toBeInTheDocument();
    });
  });
  it("no longer offers Queue position but still renders a saved one", async () => {
    const template = {
      ...portraitStickerTemplate,
      elements: [
        ...portraitStickerTemplate.elements,
        {
          id: "queue",
          kind: "field" as const,
          field: "queue_position" as const,
          xMm: 1,
          yMm: 1,
          widthMm: 20,
          heightMm: 5,
          fontSizeMm: 3,
          bold: false,
          align: "left" as const,
        },
      ],
    };
    render(<StickerDesigner initialTemplate={template} />);
    openAdd();
    await screen.findByRole("menuitem", { name: "Text" });
    expect(screen.queryByRole("menuitem", { name: /Queue/ })).toBeNull();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(
      screen.getByRole("button", { name: "Select Queue position" }),
    ).toBeInTheDocument();
  });
  it("keeps the Add menu, with the Logo entry, when every field is on the label", async () => {
    render(<StickerDesigner locationId="booth" />);
    const isField = (item: HTMLElement) =>
      !["Text", "Logo"].includes(item.textContent ?? "");
    for (let i = 0; i < 6; i++) {
      await screen.findByRole("button", { name: "Add field" });
      openAdd();
      const field = (await screen.findAllByRole("menuitem")).find(isField);
      if (!field) break;
      fireEvent.click(field);
    }
    expect(
      await screen.findByRole("menuitem", { name: "Logo" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
  });
  it("keeps the Logo entry out of the toolbar", () => {
    render(<StickerDesigner locationId="booth" />);
    expect(
      within(screen.getByRole("toolbar")).queryByRole("button", {
        name: /logo/i,
      }),
    ).toBeNull();
  });
  it("shows the printer's width range and flags an out-of-range width as it is typed", async () => {
    render(
      <StickerDesigner
        initialTemplate={{
          ...portraitStickerTemplate,
          widthMm: 40,
          heightMm: 30,
        }}
        printer={{
          model: "B1",
          connector: "bridge",
          labelWidthMm: 40,
          labelHeightMm: 30,
          widthRangeMm: { min: 20, max: 50 },
        }}
      />,
    );
    expect(screen.getByText("20–50 mm")).toHaveClass("sr-only");
    expect(screen.getByText("20–500 mm")).toHaveClass("sr-only");
    expect(screen.getByLabelText("Width (mm)")).toHaveAccessibleDescription(
      "20–50 mm",
    );
    expect(
      screen.getByRole("button", { name: "Length limits" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Width limits" }));
    expect(
      await screen.findByText("Width can be 20–50 mm."),
    ).toBeInTheDocument();
    const width = screen.getByLabelText("Width (mm)");
    fireEvent.change(width, { target: { value: "60" } });
    expect(screen.getByText("Allowed 20–50 mm")).toHaveClass(
      "text-destructive",
    );
    expect(width).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(width, { target: { value: "45" } });
    expect(screen.getByText("20–50 mm")).toBeInTheDocument();
  }, 30_000);
  it("falls back to the schema bounds without a printer", () => {
    render(<StickerDesigner />);
    expect(screen.getByText("20–200 mm")).toBeInTheDocument();
    expect(screen.getByText("20–500 mm")).toBeInTheDocument();
  });
  it("adds and removes an optional field and can undo the removal", async () => {
    render(<StickerDesigner />);
    await addItem("Booth name");
    expect(
      screen.getByRole("button", { name: "Select Booth name" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove field" }));
    expect(
      screen.queryByRole("button", { name: "Select Booth name" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(
      screen.getByRole("button", { name: "Select Booth name" }),
    ).toBeInTheDocument();
  });
  describe("undo shortcut", () => {
    function edit() {
      const width = screen.getByLabelText("Width (mm)");
      fireEvent.change(width, { target: { value: "20" } });
      fireEvent.blur(width);
      expect(screen.getByLabelText("Width (mm)")).toHaveValue(20);
    }
    it("undoes on Ctrl+Z and Meta+Z from a canvas element, with the button advertising it", () => {
      const { container } = render(<StickerDesigner />);
      expect(screen.getByRole("button", { name: "Undo" })).toHaveAttribute(
        "aria-keyshortcuts",
        "Control+Z Meta+Z",
      );
      edit();
      const element = screen.getByRole("button", {
        name: "Select Order number",
      });
      expect(fireEvent.keyDown(element, { key: "z", ctrlKey: true })).toBe(
        false,
      );
      expect(screen.getByLabelText("Width (mm)")).toHaveValue(40);
      edit();
      fireEvent.keyDown(container.firstElementChild as Element, {
        key: "z",
        metaKey: true,
      });
      expect(screen.getByLabelText("Width (mm)")).toHaveValue(40);
    });
    it("undoes from a layers-panel button", () => {
      render(<StickerDesigner />);
      edit();
      const layer = screen.getByRole("button", { name: "Order number" });
      fireEvent.keyDown(layer, { key: "z", ctrlKey: true });
      expect(screen.getByLabelText("Width (mm)")).toHaveValue(40);
    });
    it("leaves native undo alone inside inputs and ignores Shift, Alt and empty history", () => {
      render(<StickerDesigner />);
      const element = screen.getByRole("button", {
        name: "Select Order number",
      });
      expect(fireEvent.keyDown(element, { key: "z", ctrlKey: true })).toBe(
        true,
      );
      edit();
      const width = screen.getByLabelText("Width (mm)");
      expect(fireEvent.keyDown(width, { key: "z", ctrlKey: true })).toBe(true);
      fireEvent.keyDown(element, { key: "z", ctrlKey: true, shiftKey: true });
      fireEvent.keyDown(element, { key: "y", ctrlKey: true });
      expect(screen.getByLabelText("Width (mm)")).toHaveValue(20);
    });
  });
  describe("removing and editing", () => {
    it("removes a field with its chip X and restores it with Undo", () => {
      render(<StickerDesigner />);
      fireEvent.click(
        screen.getByRole("button", { name: "Remove Customer name" }),
      );
      expect(
        screen.queryByRole("button", { name: "Select Customer name" }),
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(
        screen.getByRole("button", { name: "Select Customer name" }),
      ).toBeInTheDocument();
    });
    it("removes the selected canvas element with Delete or Backspace", () => {
      render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
      const field = screen.getByRole("button", {
        name: "Select Customer name",
      });
      fireEvent.keyDown(field, { key: "Delete" });
      expect(
        screen.queryByRole("button", { name: "Select Customer name" }),
      ).not.toBeInTheDocument();
      const other = screen.getAllByRole("button", { name: /^Select / })[0];
      fireEvent.keyDown(other, { key: "Backspace" });
      expect(screen.getAllByRole("button", { name: /^Select / })).toHaveLength(
        portraitStickerTemplate.elements.length - 2,
      );
    });
    it("selects and focuses the adjacent element after Delete", async () => {
      render(<StickerDesigner />);
      const [first, second] = screen.getAllByRole("button", {
        name: /^Select /,
      });
      const nextName = second.getAttribute("aria-label");
      fireEvent.keyDown(first, { key: "Delete" });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: nextName as string })).toBe(
          document.activeElement,
        ),
      );
      expect(
        screen.getByRole("button", { name: nextName as string }),
      ).toHaveAttribute("aria-pressed", "true");
    });
    it("never removes the last element", () => {
      render(<StickerDesigner />);
      const count = portraitStickerTemplate.elements.length;
      for (let index = 0; index < count; index += 1) {
        const [first] = screen.getAllByRole("button", { name: /^Select / });
        fireEvent.keyDown(first, { key: "Delete" });
      }
      expect(screen.getAllByRole("button", { name: /^Select / })).toHaveLength(
        1,
      );
      expect(
        screen.getByRole("button", { name: "Remove field" }),
      ).toHaveAttribute("aria-disabled", "true");
      expect(
        screen.getByRole("button", { name: /^Remove (?!field)/ }),
      ).toBeDisabled();
    });
    it("removes through the panel header button", () => {
      render(<StickerDesigner initialTemplate={portraitStickerTemplate} />);
      fireEvent.click(screen.getByRole("button", { name: "Remove field" }));
      expect(screen.getAllByRole("button", { name: /^Select / })).toHaveLength(
        portraitStickerTemplate.elements.length - 1,
      );
    });
    it("titles the panel with the selected element and follows selection", () => {
      render(<StickerDesigner />);
      fireEvent.click(
        screen.getByRole("button", { name: "Select Customer name" }),
      );
      expect(
        screen.getByRole("heading", { name: "Editing: Customer name" }),
      ).toBeInTheDocument();
      const [other] = screen
        .getAllByRole("button", { name: /^Select / })
        .filter((button) => button.getAttribute("aria-pressed") === "false");
      fireEvent.click(other);
      expect(
        screen.queryByRole("heading", { name: "Editing: Customer name" }),
      ).not.toBeInTheDocument();
    });
    it("toggles bold and sets alignment from buttons", () => {
      render(<StickerDesigner />);
      const bold = screen.getByRole("button", { name: "Bold" });
      expect(screen.getByRole("heading", { name: "Text" })).toBeVisible();
      expect(
        screen.getByRole("spinbutton", { name: "Text size" }),
      ).toBeVisible();
      const start = bold.getAttribute("aria-pressed");
      expect(["true", "false"]).toContain(start);
      const flipped = start === "true" ? "false" : "true";
      fireEvent.click(bold);
      expect(bold).toHaveAttribute("aria-pressed", flipped);
      fireEvent.click(bold);
      expect(bold).toHaveAttribute("aria-pressed", start);
      fireEvent.click(screen.getByRole("button", { name: "Align right" }));
      expect(
        screen.getByRole("button", { name: "Align right" }),
      ).toHaveAttribute("aria-pressed", "true");
    });
  });
  describe("print preview dialog", () => {
    it("opens in a dialog with the image and closes", async () => {
      const urlStatics = URL as unknown as Record<string, unknown>;
      const original = {
        createObjectURL: urlStatics.createObjectURL,
        revokeObjectURL: urlStatics.revokeObjectURL,
      };
      urlStatics.createObjectURL = vi.fn(() => "blob:preview");
      urlStatics.revokeObjectURL = vi.fn();
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue({ ok: true, blob: async () => new Blob(["x"]) }),
      );
      try {
        render(<StickerDesigner />);
        expect(screen.queryByRole("dialog")).toBeNull();
        fireEvent.click(
          screen.getByRole("button", { name: "Render print preview" }),
        );
        const dialog = await screen.findByRole("dialog");
        expect(dialog).toHaveTextContent("Print preview");
        expect(dialog).toHaveTextContent("does not print");
        expect(
          await screen.findByAltText("Rendered sample sticker"),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      } finally {
        urlStatics.createObjectURL = original.createObjectURL;
        urlStatics.revokeObjectURL = original.revokeObjectURL;
        vi.unstubAllGlobals();
      }
    });
  });
  describe("logo", () => {
    const first = `${"a".repeat(8)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.png`;
    const second = first.replace(
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
    );
    const fileInput = () =>
      document.querySelector('input[type="file"]') as HTMLInputElement;
    const pick = (_label?: string) => {
      fireEvent.change(fileInput(), {
        target: {
          files: [
            new File([new Uint8Array([1])], "logo.png", { type: "image/png" }),
          ],
        },
      });
    };

    it("opens the file picker from the Add menu Logo entry and describes the format limits to assistive tech", async () => {
      render(<StickerDesigner locationId="booth" />);
      openAdd();
      const entry = await screen.findByRole("menuitem", { name: "Logo" });
      expect(entry).toHaveAccessibleDescription(
        expect.stringContaining("512 KB"),
      );
      const hint = document.getElementById(
        entry.getAttribute("aria-describedby") ?? "",
      );
      expect(hint).not.toHaveClass("sr-only");
      expect(hint).toBeVisible();
      const clicked = vi.spyOn(fileInput(), "click");
      fireEvent.click(entry);
      expect(clicked).toHaveBeenCalled();
      expect(fileInput()).toHaveAttribute("aria-hidden", "true");
    });
    it("offers Replace and Remove logo in the Add menu once a logo exists", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      const view = render(<StickerDesigner locationId="booth" />);
      pick();
      await screen.findByAltText("Logo");
      const clicked = vi.spyOn(fileInput(), "click");
      openAdd();
      fireEvent.click(
        await screen.findByRole("menuitem", { name: "Replace logo" }),
      );
      expect(clicked).toHaveBeenCalled();
      openAdd();
      fireEvent.click(
        await screen.findByRole("menuitem", { name: "Remove logo" }),
      );
      expect(screen.queryByAltText("Logo")).not.toBeInTheDocument();
      view.unmount();
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
    });
    it("disables Remove logo in the Add menu while the logo layer is locked", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      render(<StickerDesigner locationId="booth" />);
      pick();
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: /^Lock logo/i }));
      removeLogo.mockClear();
      openAdd();
      const item = await screen.findByRole("menuitem", {
        name: /^Remove logo.*Unlock to delete/,
      });
      expect(item).toHaveAttribute("data-disabled");
      fireEvent.click(item);
      expect(removeLogo).not.toHaveBeenCalled();
    });
    it("shows the limits as visible text while no logo exists", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      render(<StickerDesigner locationId="booth" />);
      expect(screen.getByText(/512 KB and 1024 by 1024/)).toBeVisible();
      pick("Upload logo");
      await screen.findByAltText("Logo");
      expect(document.getElementById("designer-logo-hint")).toBeNull();
    });
    it("offers no upload without a booth", () => {
      render(<StickerDesigner />);
      openAdd();
      expect(screen.queryByRole("menuitem", { name: "Logo" })).toBeNull();
      expect(document.querySelector('input[type="file"]')).toBeNull();
    });
    it("uploads a logo, shows it in the preview and replaces it", async () => {
      upload
        .mockResolvedValueOnce({
          ok: true,
          path: first,
          url: "https://signed/1",
        })
        .mockResolvedValueOnce({
          ok: true,
          path: second,
          url: "https://signed/2",
        });
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      const view = render(<StickerDesigner locationId="booth" />);
      pick("Upload logo");
      const image = await screen.findByAltText("Logo");
      expect(image.getAttribute("src")).toBe("https://signed/1");
      const body = upload.mock.calls[0][0] as FormData;
      expect(body.get("locationId")).toBe("booth");
      pick("Replace logo");
      await waitFor(() =>
        expect(screen.getByAltText("Logo").getAttribute("src")).toBe(
          "https://signed/2",
        ),
      );
      expect(screen.getAllByAltText("Logo")).toHaveLength(1);
      // Undo can bring the first logo back, so its file stays.
      expect(removeLogo).not.toHaveBeenCalled();
      view.unmount();
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
    });
    it("shows the server's reason when an upload is rejected", async () => {
      upload.mockResolvedValueOnce({
        ok: false,
        error: "The logo must be a PNG or JPEG.",
      });
      render(<StickerDesigner locationId="booth" />);
      pick("Upload logo");
      expect(await screen.findByRole("alert")).toHaveTextContent("PNG or JPEG");
      expect(screen.queryByAltText("Logo")).not.toBeInTheDocument();
    });
    it("deletes a removed logo's file only once the designer is left", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      const view = render(<StickerDesigner locationId="booth" />);
      pick("Upload logo");
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: "Remove logo" }));
      expect(screen.queryByAltText("Logo")).not.toBeInTheDocument();
      expect(removeLogo).not.toHaveBeenCalled();
      view.unmount();
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
    });
    const uploaded = {
      ok: true as const,
      path: first,
      url: "https://signed/1",
    };
    const saveDesign = () =>
      fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    const logosSent = () =>
      (
        save.mock.lastCall?.[1] as { elements: { kind: string }[] }
      ).elements.filter((element) => element.kind === "logo").length;

    it("saves a logo restored by Undo, its file never having been deleted", async () => {
      upload.mockResolvedValueOnce(uploaded);
      save.mockResolvedValue({ ok: true });
      const view = render(<StickerDesigner locationId="booth" />);
      pick();
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: "Remove logo" }));
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(await screen.findByAltText("Logo")).toBeInTheDocument();
      saveDesign();
      await waitFor(() => expect(logosSent()).toBe(1));
      await screen.findByText("Design saved for this booth.");
      view.unmount();
      expect(removeLogo).not.toHaveBeenCalled();
    });
    it("deletes an upload that Undo has taken back for good", async () => {
      upload.mockResolvedValueOnce(uploaded);
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      render(<StickerDesigner locationId="booth" />);
      pick();
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
    });
    const slowUpload = () => {
      let finish: () => void = () => {};
      upload.mockImplementationOnce(
        () => new Promise((resolve) => (finish = () => resolve(uploaded))),
      );
      return () => act(async () => finish());
    };
    it("keeps edits made while a logo uploads", async () => {
      const finish = slowUpload();
      save.mockResolvedValue({ ok: true });
      render(<StickerDesigner locationId="booth" />);
      pick();
      typeWidth("50");
      await finish();
      expect(screen.getByLabelText("Width (mm)")).toHaveValue(50);
      expect(screen.getByAltText("Logo")).toBeInTheDocument();
    });
    it("leaves one logo when Undo restores the old one during an upload", async () => {
      upload.mockResolvedValueOnce({ ...uploaded, path: second });
      render(<StickerDesigner locationId="booth" />);
      pick();
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: "Remove logo" }));
      const finish = slowUpload();
      pick();
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      await finish();
      expect(screen.getAllByAltText("Logo")).toHaveLength(1);
    });
    it("asks before leaving while a logo uploads", async () => {
      const finish = slowUpload();
      save.mockResolvedValue({ ok: true });
      render(<StickerDesigner locationId="booth" />);
      pick();
      expect(blocksReload()).toBe(true);
      await finish();
    });
    it("does not bring back a logo removed while its replacement uploads", async () => {
      upload.mockResolvedValueOnce({ ...uploaded, path: second });
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      removeLogo.mockClear();
      render(<StickerDesigner locationId="booth" />);
      pick();
      await screen.findByAltText("Logo");
      const finish = slowUpload();
      pick();
      fireEvent.click(screen.getByRole("button", { name: "Remove logo" }));
      await finish();
      expect(screen.queryByAltText("Logo")).not.toBeInTheDocument();
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
    });
    it("deletes an upload that finishes after the designer is left", async () => {
      const finish = slowUpload();
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      removeLogo.mockClear();
      const view = render(<StickerDesigner locationId="booth" />);
      pick();
      view.unmount();
      await finish();
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
    });
    it("sends logo elements and the location to the print preview", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      const fetchMock = vi
        .fn()
        .mockResolvedValue({ ok: false, json: async () => ({}) });
      vi.stubGlobal("fetch", fetchMock);
      try {
        render(<StickerDesigner locationId="booth" />);
        pick("Upload logo");
        await screen.findByAltText("Logo");
        fireEvent.click(
          screen.getByRole("button", { name: "Render print preview" }),
        );
        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(fetchMock.mock.calls[0][0]).toBe(
          "/api/sticker-preview?location=booth",
        );
        const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string) as {
          elements: { kind: string }[];
        };
        expect(sent.elements.some((element) => element.kind === "logo")).toBe(
          true,
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
  describe("leaving with unsaved changes", () => {
    const edit = () => typeWidth("50");

    it("asks nothing until something changes, or once the change is undone", () => {
      render(<StickerDesigner locationId="booth" />);
      expect(blocksReload()).toBe(false);
      edit();
      expect(blocksReload()).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(blocksReload()).toBe(false);
    });
    it("asks nothing right after a save", async () => {
      save.mockResolvedValue({ ok: true });
      render(<StickerDesigner locationId="booth" />);
      edit();
      fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
      await screen.findByText("Design saved for this booth.");
      expect(blocksReload()).toBe(false);
    });
    it("asks nothing when a layer flag is switched on and off again", () => {
      render(<StickerDesigner locationId="booth" />);
      for (const name of [/^Lock drink/i, /^Unlock drink/i])
        fireEvent.click(screen.getByRole("button", { name }));
      expect(blocksReload()).toBe(false);
    });
    it("counts text still being typed on the sticker", () => {
      const id = "30000000-0000-4000-8000-000000000001";
      render(
        <StickerDesigner
          locationId="booth"
          initialTemplate={{
            ...portraitStickerTemplate,
            elements: [
              {
                id,
                kind: "text",
                text: "Hello",
                xMm: 3,
                yMm: 15,
                widthMm: 20,
                heightMm: 6,
                fontSizeMm: 3,
                bold: false,
                align: "left",
              },
            ],
          }}
        />,
      );
      fireEvent.doubleClick(
        document.querySelector(`[data-element-id="${id}"]`)!,
      );
      const editor = screen.getByLabelText("Edit text on the sticker");
      expect(blocksReload()).toBe(false);
      fireEvent.change(editor, { target: { value: "Fresh" } });
      expect(blocksReload()).toBe(true);
      fireEvent.keyDown(editor, { key: "Escape" });
      expect(blocksReload()).toBe(false);
    });
    it("stays on the booth when the vendor declines to discard the changes", () => {
      const push = vi.fn();
      Object.assign(router, { push });
      const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
      render(
        <>
          <BoothSwitcher
            currentId="booth"
            booths={[
              { id: "booth", label: "One" },
              { id: "other", label: "Two" },
            ]}
          />
          <StickerDesigner locationId="booth" />
        </>,
      );
      const picker = screen.getByRole("combobox", { name: "Booth" });
      const choose = () =>
        fireEvent.change(picker, { target: { value: "other" } });
      edit();
      choose();
      expect(ask).toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      expect(picker).toHaveValue("booth");
      ask.mockReturnValue(true);
      choose();
      expect(push).toHaveBeenCalledWith(
        "/dashboard/printers/designer?location=other",
      );
      ask.mockRestore();
    });
  });
});
