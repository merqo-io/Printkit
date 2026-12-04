"use client";

import { FormError } from "@merqo/ui";
import { CanvasElement } from "./canvas-element";
import { DesignerToolbar } from "./designer-toolbar";
import { PositionPanel } from "./position-panel";
import { PrintStatus, printOutcomeOf, type PrintOutcome } from "./print-status";
import { useOfflineRecheck } from "./use-offline-recheck";
import { useRenderedPreview } from "./use-rendered-preview";
import { sendTestPrint } from "../actions";
import { saveStickerDesign } from "./actions";
import { StickerSize } from "./sticker-size";
import { PrinterFitNotice, type DesignerPrinter } from "./printer-fit-notice";
import { AddFieldButtons } from "./add-field-buttons";
import {
  arrowDelta,
  clampPosition,
  clampEdit,
  arrowChange,
  withValues,
  type DragState,
} from "./sticker-move";
import { HistoryButtons, selectionAfterUndo } from "./history-buttons";
import { useResizeDrag } from "./use-resize-drag";
import { fitTemplateToSize } from "@/lib/sticker-fit";
import { startTemplateFor } from "@/lib/sticker-start";
import { PreviewDialog } from "./preview-dialog";
import { focusCanvasElement, neighbourId } from "./element-focus";
import { rejectedEditMessage } from "./update-error";
import { FieldChips } from "./field-chips";
import {
  discardLogo,
  LogoPanel,
  newLogoElement,
  uploadLogo,
} from "./logo-panel";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  stickerTemplateSchema,
  type StickerTemplate,
} from "@/lib/sticker-template";

type Element = StickerTemplate["elements"][number];

export function StickerDesigner({
  locationId,
  initialTemplate,
  initialLogoUrls = {},
  printer,
}: {
  printer?: DesignerPrinter;
  locationId?: string;
  initialTemplate?: StickerTemplate;
  initialLogoUrls?: Record<string, string>;
}) {
  const [logoUrls, setLogoUrls] = useState(initialLogoUrls);
  const [uploading, setUploading] = useState(false);
  const start = useMemo(
    () => initialTemplate ?? startTemplateFor(printer),
    [initialTemplate, printer],
  );
  const [template, setTemplate] = useState<StickerTemplate>(start);
  const [selectedId, setSelectedId] = useState(start.elements[0].id);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<StickerTemplate[]>([]);
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printOutcome, setPrintOutcome] = useState<PrintOutcome>(null);
  const latestTemplate = useRef(template);
  const { rendered, showRendered } = useRenderedPreview();
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewVersion = useRef(0);
  const editVersion = useRef(0);
  useEffect(() => {
    latestTemplate.current = template;
  }, [template]);
  const offline = Boolean(printer?.offline);
  const recheck = useOfflineRecheck(offline);
  const drag = useRef<DragState | null>(null);
  const selected = template.elements.find(
    (element) => element.id === selectedId,
  );

  // True while typed edits in one number field fold into a single Undo entry.
  const foldTyping = useRef(false);

  // `continuing` is undefined for edits that are not typed into a number field.
  function update(next: StickerTemplate, continuing?: boolean) {
    const fold = continuing === true && foldTyping.current;
    foldTyping.current = false;
    const result = stickerTemplateSchema.safeParse(next);
    if (!result.success) {
      const resized =
        next.widthMm !== template.widthMm ||
        next.heightMm !== template.heightMm;
      setError(
        rejectedEditMessage(
          result.error.issues,
          resized,
          Boolean(printer && printer.connector !== "vendor_cloud"),
        ),
      );
      return;
    }
    invalidate();
    setRendering(false);
    setError("");
    if (!fold) setHistory((items) => [...items.slice(-19), template]);
    foldTyping.current = continuing !== undefined;
    setTemplate(result.data);
  }

  function undoEdit() {
    const previous = history[history.length - 1];
    if (!previous) return;
    invalidate();
    setTemplate(previous);
    setSelectedId(selectionAfterUndo(previous, selectedId));
    setHistory((items) => items.slice(0, -1));
    setError("");
  }

  function resetEdits() {
    invalidate();
    setRendering(false);
    setHistory((items) => [...items.slice(-19), template]);
    setTemplate(start);
    setSelectedId(start.elements[0].id);
    setError("");
  }

  // Any edit makes an in-flight or finished preview and the saved status stale.
  function invalidate() {
    previewVersion.current += 1;
    editVersion.current += 1;
    showRendered(null);
    setPreviewOpen(false);
    setSaved(false);
    setDirty(true);
    setPrintOutcome(null);
  }

  async function renderPreview() {
    const version = ++previewVersion.current;
    showRendered(null);
    setPreviewOpen(true);
    setRendering(true);
    setError("");
    try {
      // The route draws logos only for a location the vendor owns.
      const query = locationId
        ? `?location=${encodeURIComponent(locationId)}`
        : "";
      const response = await fetch(`/api/sticker-preview${query}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(template),
        // A stalled request must not leave the button spinning forever.
        signal: AbortSignal.timeout(20_000),
      });
      if (version !== previewVersion.current) return;
      if (!response.ok) {
        const data: unknown = await response.json();
        const overflow =
          typeof data === "object" &&
          data !== null &&
          "error" in data &&
          data.error === "text_overflow";
        setError(
          overflow
            ? "Some text does not fit. Enlarge its field or reduce the text size."
            : "Could not render the preview. Check the design and try again.",
        );
        return;
      }
      const blob = await response.blob();
      if (version !== previewVersion.current) return;
      showRendered(URL.createObjectURL(blob));
    } catch {
      if (version === previewVersion.current)
        setError(
          "Could not render the preview. Check your connection and try again.",
        );
    } finally {
      if (version === previewVersion.current) setRendering(false);
    }
  }

  // "stale" means the design was edited while the save was in flight.
  async function save(): Promise<"saved" | "failed" | "stale"> {
    if (!locationId) return "failed";
    setSaving(true);
    setSaved(false);
    const version = editVersion.current;
    const result = await saveStickerDesign(
      locationId,
      latestTemplate.current,
    ).catch(() => ({
      ok: false as const,
      error: "Could not save your design. Please try again.",
    }));
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return "failed";
    }
    if (version !== editVersion.current) return "stale";
    setSaved(true);
    setDirty(false);
    return "saved";
  }

  // One retry covers an edit made during the save; after that the vendor decides.
  async function saveForPrint(): Promise<boolean> {
    let outcome = await save();
    if (outcome === "stale") {
      await new Promise((resolve) => setTimeout(resolve, 0));
      outcome = await save();
    }
    if (outcome === "stale") {
      setPrintOutcome({
        tone: "info",
        text: "Design changed while saving, press Print test label again.",
      });
    }
    return outcome === "saved";
  }

  async function printTest() {
    if (!locationId || printing) return;
    setPrinting(true);
    setPrintOutcome(null);
    try {
      if (dirty && !(await saveForPrint())) return;
      const result = await sendTestPrint(locationId);
      setPrintOutcome(printOutcomeOf(result));
    } catch {
      setPrintOutcome({
        tone: "error",
        text: "Could not send the test label. Please try again.",
      });
    } finally {
      setPrinting(false);
    }
  }

  function printBlockReason() {
    if (!printer) return "Add a printer to this booth to print a test label.";
    if (printer.offline)
      return "The printer is offline. Test printing is off until it is back online.";
    return "";
  }
  const printBlocker = printBlockReason();

  function updateElement(
    id: string,
    values: Partial<Element>,
    continuing?: boolean,
  ) {
    update(withValues(template, id, values), continuing);
  }

  const resizing = useResizeDrag(template, (next, undoTo) => {
    invalidate();
    setRendering(false);
    setError("");
    if (undoTo) setHistory((items) => [...items.slice(-19), undoTo]);
    setTemplate(next);
  });

  const logo = template.elements.find(
    (element): element is Extract<Element, { kind: "logo" }> =>
      element.kind === "logo",
  );

  const forgetLogoUrl = (path: string) =>
    setLogoUrls((urls) =>
      Object.fromEntries(Object.entries(urls).filter(([key]) => key !== path)),
    );

  async function chooseLogo(file: File) {
    if (!locationId) return;
    setUploading(true);
    setError("");
    const result = await uploadLogo(locationId, file);
    setUploading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setLogoUrls((urls) => ({ ...urls, [result.path]: result.url }));
    if (logo) {
      updateElement(logo.id, { path: result.path });
      discardLogo(locationId, logo.path, forgetLogoUrl);
      return;
    }
    const added = newLogoElement(template, result.path);
    update({ ...template, elements: [...template.elements, added] });
    setSelectedId(added.id);
  }

  // Removal goes through update(), so it lands on the Undo history like any other edit.
  function removeElement(target: Element) {
    if (template.elements.length < 2) return;
    const elements = template.elements.filter(
      (element) => element.id !== target.id,
    );
    update({ ...template, elements });
    const nextId = neighbourId(template.elements, elements, target.id);
    setSelectedId(nextId);
    focusCanvasElement(nextId);
    if (target.kind === "logo" && locationId)
      discardLogo(locationId, target.path, forgetLogoUrl);
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, element: Element) {
    const canvas = event.currentTarget.parentElement;
    if (!canvas) return;
    setSelectedId(element.id);
    drag.current = {
      id: element.id,
      x: element.xMm,
      y: element.yMm,
      startX: event.clientX,
      startY: event.clientY,
      canvasWidth: canvas.getBoundingClientRect().width,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function endDrag() {
    drag.current = null;
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    const element = template.elements.find((item) => item.id === current?.id);
    if (!current || !element || !current.canvasWidth) return;
    const scale = template.widthMm / current.canvasWidth;
    const { xMm, yMm } = clampPosition(
      template,
      element,
      current.x + (event.clientX - current.startX) * scale,
      current.y + (event.clientY - current.startY) * scale,
    );
    updateElement(current.id, { xMm, yMm });
  }

  // Arrow keys give keyboard users the same movement as dragging, clamped to
  // the same printable area. Alt or Ctrl with an arrow resizes instead.
  function nudge(event: KeyboardEvent<HTMLButtonElement>, element: Element) {
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removeElement(element);
      return;
    }
    const [dx, dy] = arrowDelta(event.key, event.shiftKey);
    if (!dx && !dy) return;
    event.preventDefault();
    setSelectedId(element.id);
    const change = arrowChange(
      template,
      element,
      [dx, dy],
      event.altKey || event.ctrlKey,
    );
    if (change) updateElement(element.id, change);
  }

  return (
    <div className="space-y-5">
      <DesignerToolbar
        canSave={Boolean(locationId)}
        saving={saving}
        saved={saved}
        rendering={rendering}
        printing={printing}
        printDisabled={Boolean(printBlocker)}
        onSave={() => void save()}
        onRender={renderPreview}
        onPrint={() => void printTest()}
      />
      <PrintStatus
        blocker={locationId ? printBlocker : ""}
        onCheckAgain={locationId && offline ? recheck : undefined}
        standardLabelOnly={printer?.connector === "vendor_cloud"}
        outcome={printOutcome}
      />
      <PreviewDialog
        open={previewOpen}
        onOpenChange={(open) => {
          setPreviewOpen(open);
          if (!open) setError("");
        }}
        rendering={rendering}
        rendered={rendered}
        error={error}
        widthMm={template.widthMm}
        heightMm={template.heightMm}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <section
          aria-label="Sticker preview"
          className="bg-muted flex min-h-[32rem] items-center justify-center overflow-auto rounded-xl p-6"
        >
          <div
            aria-label={`Sticker preview, ${template.widthMm} by ${template.heightMm} millimetres`}
            data-sticker-canvas
            className="relative w-full max-w-[320px] bg-white text-black shadow-md"
            style={{
              aspectRatio: `${template.widthMm} / ${template.heightMm}`,
              containerType: "inline-size",
            }}
          >
            <p id="designer-move-hint" className="sr-only">
              Press the arrow keys to move this field by 1 millimetre, or hold
              Shift to move it by 10. Hold Alt or Ctrl with the arrow keys to
              resize it instead: Right and Down grow it, Left and Up shrink it.
              You can also drag the handles around the selected field.
            </p>
            {template.elements.map((element) => (
              <CanvasElement
                key={element.id}
                template={template}
                printer={printer}
                element={element}
                pressed={selectedId === element.id}
                logoUrls={logoUrls}
                onKeyDown={(event) => nudge(event, element)}
                onPointerDown={(event) => startDrag(event, element)}
                onPointerMove={moveDrag}
                onPointerEnd={endDrag}
                onSelect={() => setSelectedId(element.id)}
                onResizeStart={(event, handle) =>
                  resizing.start(event, element, handle)
                }
                onResizeMove={resizing.move}
                onResizeEnd={resizing.end}
              />
            ))}
          </div>
        </section>
        <section aria-label="Sticker settings" className="space-y-6">
          <PrinterFitNotice
            printer={printer}
            template={template}
            onMatch={() =>
              printer &&
              update(
                fitTemplateToSize(
                  template,
                  printer.labelWidthMm,
                  printer.labelHeightMm,
                ),
              )
            }
          />
          <StickerSize template={template} onChange={update} />
          <div>
            <h2 className="text-base font-semibold">Fields</h2>
            <p className="text-muted-foreground text-sm">
              Select a field, then drag it on the sticker or use the arrow keys.
            </p>
            <FieldChips
              elements={template.elements}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onRemove={removeElement}
            />
          </div>
          {selected ? (
            <PositionPanel
              selected={selected}
              canRemove={template.elements.length > 1}
              accepts={(key, value) =>
                // Finished when clamping would not change what was typed.
                clampEdit(template, selected, { [key]: value })[key] === value
              }
              onChange={(values, continuing) =>
                updateElement(
                  selected.id,
                  clampEdit(template, selected, values),
                  continuing,
                )
              }
              onRemove={() => removeElement(selected)}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Select a field on the sticker or in the list to edit it.
            </p>
          )}
          <AddFieldButtons
            template={template}
            onAdd={(element) => {
              update({
                ...template,
                elements: [...template.elements, element],
              });
              setSelectedId(element.id);
            }}
          />
          {locationId && (
            <LogoPanel
              hasLogo={Boolean(logo)}
              uploading={uploading}
              onFile={(file) => void chooseLogo(file)}
            />
          )}
          {/* Space is always reserved so a message never pushes the page taller. */}
          <div className="h-[4.5rem] overflow-y-auto">
            {!previewOpen && <FormError message={error} />}
          </div>
          <HistoryButtons
            canUndo={history.length > 0}
            onUndo={undoEdit}
            onReset={resetEdits}
          />
        </section>
      </div>
    </div>
  );
}
