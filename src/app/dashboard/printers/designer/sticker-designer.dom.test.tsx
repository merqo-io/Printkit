// @vitest-environment jsdom
import {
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
import { defaultStickerTemplate } from "@/lib/sticker-template";
import { StickerDesigner } from "./sticker-designer";

describe("sticker designer prototype", () => {
  beforeEach(() => {
    save.mockReset();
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
  it("shows a Match chip when the printer label size differs, and nothing when it matches", () => {
    const printer = {
      model: "FP-N20W",
      connector: "cloud_poll",
      labelWidthMm: 50,
      labelHeightMm: 30,
    };
    const { rerender } = render(
      <StickerDesigner
        initialTemplate={defaultStickerTemplate}
        printer={printer}
      />,
    );
    const chip = screen.getByRole("note");
    expect(chip).toHaveTextContent("Printer label is 50×30 mm");
    expect(chip).toHaveAttribute(
      "title",
      expect.stringMatching(
        /label is 50 by 30 mm, but this sticker is 40 by 60/,
      ),
    );
    expect(chip).toContainElement(
      screen.getByRole("button", { name: "Match printer size" }),
    );
    expect(screen.queryByText(/scaled to fit the label/)).toBeNull();
    rerender(
      <StickerDesigner
        initialTemplate={defaultStickerTemplate}
        printer={{ ...printer, labelWidthMm: 40, labelHeightMm: 60 }}
      />,
    );
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
  it("shrinks below the field extents without an error when a printer is paired", () => {
    render(
      <StickerDesigner
        initialTemplate={defaultStickerTemplate}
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
  it("fits the design to the printer label with Match printer size and saves it", async () => {
    save.mockResolvedValueOnce({ ok: true });
    render(
      <StickerDesigner
        initialTemplate={defaultStickerTemplate}
        locationId="booth"
        printer={{
          model: "FP-N20W",
          connector: "cloud_poll",
          labelWidthMm: 50,
          labelHeightMm: 30,
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Match printer size" }));
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Width (mm)")).toHaveValue(50);
    expect(screen.getByLabelText("Length (mm)")).toHaveValue(30);
    fireEvent.click(screen.getByRole("button", { name: "Save design" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(
        "booth",
        expect.objectContaining({ widthMm: 50, heightMm: 30 }),
      ),
    );
  });
  it("offers no Match printer size button for a Feie printer", () => {
    render(
      <StickerDesigner
        initialTemplate={defaultStickerTemplate}
        printer={{
          model: "Feie",
          connector: "vendor_cloud",
          labelWidthMm: 40,
          labelHeightMm: 30,
        }}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Match printer size" }),
    ).not.toBeInTheDocument();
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
    render(<StickerDesigner />);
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
    render(<StickerDesigner locationId="booth" />);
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
  it("places a new field clear of the existing ones", () => {
    render(<StickerDesigner />);
    // The default layout has no 30 x 6 mm gap, so free the bottom row first.
    fireEvent.click(
      screen.getByRole("button", { name: "Select Customer name" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove field" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Customer name" }));
    const read = (label: string) =>
      Number((screen.getByLabelText(label) as HTMLInputElement).value);
    const [x, y, w, h] = [
      read("Left (mm)"),
      read("Top (mm)"),
      read("Field width (mm)"),
      read("Field height (mm)"),
    ];
    for (const e of defaultStickerTemplate.elements.slice(0, -1)) {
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
      render(<StickerDesigner />);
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
      render(<StickerDesigner locationId="booth" printer={online} />);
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
      render(<StickerDesigner locationId="booth" printer={online} />);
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
      render(<StickerDesigner locationId="booth" printer={online} />);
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
      render(<StickerDesigner locationId="booth" printer={online} />);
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
      render(<StickerDesigner locationId="booth" printer={online} />);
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
      render(<StickerDesigner locationId="booth" printer={online} />);
      press();
      expect(
        await screen.findByText(/Saved design couldn.t be used/),
      ).toBeInTheDocument();
    });
    it("notes that a Feie printer prints the standard label", () => {
      render(
        <StickerDesigner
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
      render(<StickerDesigner locationId="booth" printer={online} />);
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
  it("no longer offers Queue position but still renders a saved one", () => {
    const template = {
      ...defaultStickerTemplate,
      elements: [
        ...defaultStickerTemplate.elements,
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
    expect(screen.queryByRole("button", { name: /Add Queue/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Select Queue position" }),
    ).toBeInTheDocument();
  });
  it("keeps the Add field card, with the Logo button, when every field is on the label", () => {
    render(<StickerDesigner locationId="booth" />);
    for (const button of screen.getAllByRole("button", { name: /^Add / })) {
      fireEvent.click(button);
    }
    expect(screen.getByRole("heading", { name: "Add field" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Upload logo" }),
    ).toBeInTheDocument();
  });
  it("keeps the Logo button out of the toolbar", () => {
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
          ...defaultStickerTemplate,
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
  it("adds and removes an optional field and can undo the removal", () => {
    render(<StickerDesigner />);
    fireEvent.click(screen.getByRole("button", { name: "Add Booth name" }));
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
      render(<StickerDesigner />);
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
        defaultStickerTemplate.elements.length - 2,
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
      const count = defaultStickerTemplate.elements.length;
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
      render(<StickerDesigner />);
      fireEvent.click(screen.getByRole("button", { name: "Remove field" }));
      expect(screen.getAllByRole("button", { name: /^Select / })).toHaveLength(
        defaultStickerTemplate.elements.length - 1,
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
      expect(
        screen.queryByRole("heading", { name: "Text" }),
      ).not.toBeInTheDocument();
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
    const pick = (label: string) => {
      expect(
        screen.getByRole("button", {
          name: label,
        }),
      ).toBeInTheDocument();
      fireEvent.change(fileInput(), {
        target: {
          files: [
            new File([new Uint8Array([1])], "logo.png", { type: "image/png" }),
          ],
        },
      });
    };

    it("opens the file picker from the toolbar Logo button and shows the format hint as its tooltip", () => {
      render(<StickerDesigner locationId="booth" />);
      const button = screen.getByRole("button", {
        name: "Upload logo",
      });
      expect(button).toHaveAttribute(
        "title",
        expect.stringContaining("512 KB"),
      );
      const clicked = vi.spyOn(fileInput(), "click");
      fireEvent.click(button);
      expect(clicked).toHaveBeenCalled();
    });
    it("offers Replace and Remove in a panel once a logo exists", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      render(<StickerDesigner locationId="booth" />);
      const logoButton = () =>
        screen.getByRole("button", {
          name: "Replace logo",
        });
      pick("Upload logo");
      await screen.findByAltText("Logo");
      const clicked = vi.spyOn(fileInput(), "click");
      fireEvent.click(logoButton());
      const panel = screen.getByRole("dialog", { name: "Logo" });
      expect(panel).toHaveTextContent("black and white");
      fireEvent.click(within(panel).getByRole("button", { name: "Replace" }));
      expect(clicked).toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(logoButton());
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(logoButton());
      fireEvent.pointerDown(document.body);
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(logoButton());
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Remove",
        }),
      );
      expect(screen.queryByAltText("Logo")).not.toBeInTheDocument();
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
    });
    it("keeps the limits readable to screen readers while no logo exists", () => {
      render(<StickerDesigner locationId="booth" />);
      const button = screen.getByRole("button", { name: "Upload logo" });
      expect(button).toHaveAccessibleDescription(/512 KB/);
      expect(fileInput()).toHaveAttribute("aria-hidden", "true");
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
    it("keeps the panel open when a click blurs it with no related target", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      render(<StickerDesigner locationId="booth" />);
      pick("Upload logo");
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: "Replace logo" }));
      fireEvent.blur(screen.getByRole("button", { name: "Replace" }), {
        relatedTarget: null,
      });
      expect(screen.getByRole("dialog", { name: "Logo" })).toBeInTheDocument();
    });
    it("keeps the drop highlight while the pointer crosses the button's children", () => {
      render(<StickerDesigner locationId="booth" />);
      const button = screen.getByRole("button", { name: "Upload logo" });
      fireEvent.dragOver(button);
      // jsdom's drag events carry no relatedTarget, so a MouseEvent of the same name stands in.
      fireEvent(
        button,
        new MouseEvent("dragleave", {
          bubbles: true,
          relatedTarget: button.firstElementChild,
        }),
      );
      expect(button).toHaveAttribute("data-dragging", "true");
    });
    it("rejects a dropped file that is not a PNG or JPEG without uploading", () => {
      upload.mockClear();
      render(<StickerDesigner locationId="booth" />);
      fireEvent.drop(screen.getByRole("button", { name: "Upload logo" }), {
        dataTransfer: {
          files: [new File(["x"], "logo.gif", { type: "image/gif" })],
        },
      });
      expect(screen.getByRole("alert")).toHaveTextContent("PNG or JPEG");
      expect(upload).not.toHaveBeenCalled();
    });
    it("accepts a file dropped on the Logo button and highlights it on dragover", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      render(<StickerDesigner locationId="booth" />);
      const button = screen.getByRole("button", { name: "Upload logo" });
      fireEvent.dragOver(button);
      expect(button).toHaveAttribute("data-dragging", "true");
      fireEvent.dragLeave(button);
      expect(button).toHaveAttribute("data-dragging", "false");
      fireEvent.drop(button, {
        dataTransfer: {
          files: [
            new File([new Uint8Array([1])], "logo.png", { type: "image/png" }),
          ],
        },
      });
      await screen.findByAltText("Logo");
      expect(upload).toHaveBeenCalled();
    });
    it("moves focus into the panel, returns it on Escape and closes on Tab out", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      render(<StickerDesigner locationId="booth" />);
      pick("Upload logo");
      await screen.findByAltText("Logo");
      const trigger = screen.getByRole("button", { name: "Replace logo" });
      fireEvent.click(trigger);
      const panel = screen.getByRole("dialog", { name: "Logo" });
      await waitFor(() =>
        expect(
          within(panel).getByRole("button", { name: "Replace" }),
        ).toHaveFocus(),
      );
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(trigger).toHaveFocus();
      fireEvent.click(trigger);
      fireEvent.blur(screen.getByRole("button", { name: "Replace" }), {
        relatedTarget: document.body,
      });
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    it("returns focus to the Logo button after Remove", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      render(<StickerDesigner locationId="booth" />);
      pick("Upload logo");
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: "Replace logo" }));
      fireEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(screen.getByRole("button", { name: "Upload logo" })).toHaveFocus();
    });
    it("offers no upload without a booth", () => {
      render(<StickerDesigner />);
      expect(screen.queryByRole("button", { name: "Upload logo" })).toBeNull();
      expect(screen.queryByLabelText("Upload logo")).not.toBeInTheDocument();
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
      render(<StickerDesigner locationId="booth" />);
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
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
      expect(screen.getAllByAltText("Logo")).toHaveLength(1);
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
    it("removes the logo from the design and deletes the stored file", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      removeLogo.mockResolvedValue({ ok: true, kept: false });
      render(<StickerDesigner locationId="booth" />);
      pick("Upload logo");
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: "Remove logo" }));
      expect(screen.queryByAltText("Logo")).not.toBeInTheDocument();
      expect(removeLogo).toHaveBeenCalledWith("booth", first);
      expect(
        screen.getByRole("button", { name: "Upload logo" }),
      ).toBeInTheDocument();
    });
    it("keeps showing a logo the server kept when the removal is undone", async () => {
      upload.mockResolvedValueOnce({
        ok: true,
        path: first,
        url: "https://signed/1",
      });
      removeLogo.mockResolvedValue({ ok: true, kept: true });
      render(<StickerDesigner locationId="booth" />);
      pick("Upload logo");
      await screen.findByAltText("Logo");
      fireEvent.click(screen.getByRole("button", { name: "Remove logo" }));
      await waitFor(() => expect(removeLogo).toHaveBeenCalled());
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(await screen.findByAltText("Logo")).toHaveAttribute(
        "src",
        "https://signed/1",
      );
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
});
