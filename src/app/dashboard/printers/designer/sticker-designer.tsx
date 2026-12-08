"use client";

import { alignOnSticker } from "./element-edit";
import { FormError } from "@merqo/ui";
import { CanvasElement } from "./canvas-element";
import { DesignerToolbar } from "./designer-toolbar";
import { PositionPanel } from "./position-panel";
import {
  PrintStatus,
  printBlockReason,
  printOutcomeOf,
  type PrintOutcome,
} from "./print-status";
import {
  postPreview,
  previewFailure,
  useRenderedPreview,
} from "./use-rendered-preview";
import { sendTestPrint } from "../actions";
import { saveStickerDesign } from "./actions";
import type { DesignerPrinter } from "./designer-printer";
import { AddFieldCard } from "./add-field-card";
import { arrowDelta, clampEdit, arrowChange, withValues } from "./sticker-move";
import { selectionAfterUndo, undoOnShortcut } from "./history-buttons";
import { useResizeDrag } from "./use-resize-drag";
import { useCanvasDrag } from "./use-canvas-drag";
import { fitElementsToSize, fitTemplateToSize } from "@/lib/sticker-fit";
import { useCanvasZoom } from "./canvas-zoom";
import { ZoomControls } from "./zoom-controls";
import { startTemplateFor } from "@/lib/sticker-start";
import { LogoHint } from "./logo-button";
import { PreviewDialog } from "./preview-dialog";
import { focusCanvasElement, neighbourId } from "./element-focus";
import { rejectedEditMessage } from "./update-error";
import { LayersPanel } from "./layers-panel";
import { moveLayer } from "./layer-order";
import { discardLogo, newLogoElement, uploadLogo } from "./logo-panel";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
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
  const [logoError, setLogoError] = useState("");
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
  const areaRef = useRef<HTMLElement>(null);
  const zoom = useCanvasZoom(areaRef, template.widthMm, template.heightMm);
  const selected = template.elements.find(
    (element) => element.id === selectedId,
  );

  // True while typed edits in one number field fold into a single Undo entry.
  const foldTyping = useRef(false);

  // `continuing` is undefined for edits that are not typed into a number field.
  function update(next: StickerTemplate, continuing?: boolean) {
    const fold = continuing === true && foldTyping.current;
    foldTyping.current = false;
    // A resize pulls fields back inside the margins instead of being refused.
    const resized =
      next.widthMm !== template.widthMm || next.heightMm !== template.heightMm;
    const result = stickerTemplateSchema.safeParse(
      resized ? fitElementsToSize(next) : next,
    );
    if (!result.success) {
      setError(rejectedEditMessage(result.error.issues));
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
      const response = await postPreview(template, locationId);
      if (version !== previewVersion.current) return;
      if (!response.ok) {
        setError(await previewFailure(response));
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

  const printBlocker = printBlockReason(printer);

  function updateElement(
    id: string,
    values: Partial<Element>,
    continuing?: boolean,
  ) {
    update(withValues(template, id, values), continuing);
  }

  // Edits from the panel and the canvas toolbar are held inside the margins.
  const changeElement = (e: Element, v: Partial<Element>, more?: boolean) =>
    updateElement(e.id, clampEdit(template, e, v), more);

  const resizing = useResizeDrag(template, (next, undoTo) => {
    invalidate();
    setRendering(false);
    setError("");
    if (undoTo) setHistory((items) => [...items.slice(-19), undoTo]);
    setTemplate(next);
  });

  // Every move of one drag folds into a single Undo entry, like typed edits;
  // the boundary calls keep it from merging with edits before or after.
  const dragging = useCanvasDrag(
    template,
    setSelectedId,
    (id, position) => updateElement(id, position, true),
    () => {
      foldTyping.current = false;
    },
  );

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
    // Dropped files skip the picker's accept filter, so the type is checked here too.
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setLogoError("The logo must be a PNG or JPEG.");
      return;
    }
    setUploading(true);
    setLogoError("");
    const result = await uploadLogo(locationId, file);
    setUploading(false);
    if (!result.ok) {
      setLogoError(result.error);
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
    if (template.elements.length < 2 || target.locked) return;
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

  function toggleLayer(id: string, key: "hidden" | "locked") {
    const element = template.elements.find((item) => item.id === id);
    if (element) updateElement(id, { [key]: !element[key] });
  }

  function moveElement(id: string, toIndex: number) {
    const elements = moveLayer(template.elements, id, toIndex);
    if (elements !== template.elements) update({ ...template, elements });
  }

  // Arrow keys give keyboard users the same movement as dragging, clamped to
  // the same printable area. Alt or Ctrl with an arrow resizes instead.
  function nudge(event: KeyboardEvent<HTMLButtonElement>, element: Element) {
    if (element.locked) return;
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
    <div
      tabIndex={-1}
      onKeyDown={(e) => undoOnShortcut(e, history.length > 0, undoEdit)}
      className="space-y-2 outline-none"
    >
      <DesignerToolbar
        template={template}
        onResize={update}
        canSave={Boolean(locationId)}
        saving={saving}
        rendering={rendering}
        printing={printing}
        printDisabled={Boolean(printBlocker)}
        printBlocker={locationId ? printBlocker : ""}
        canUndo={history.length > 0}
        onUndo={undoEdit}
        onReset={resetEdits}
        onSave={() => void save()}
        onRender={renderPreview}
        onPrint={() => void printTest()}
        printer={printer}
        onMatch={
          printer
            ? () =>
                update(
                  fitTemplateToSize(
                    template,
                    printer.labelWidthMm,
                    printer.labelHeightMm,
                  ),
                )
            : undefined
        }
      />
      {/* One line is always reserved so a status or error never shifts the editor. */}
      <div className="min-h-5 space-y-1 px-1">
        <PrintStatus
          blocker={locationId ? printBlocker : ""}
          standardLabelOnly={printer?.connector === "vendor_cloud"}
          outcome={printOutcome}
        />
        <LogoHint hasBooth={Boolean(locationId)} hasLogo={Boolean(logo)} />
        {saved && (
          <p role="status" className="text-muted-foreground text-xs">
            Design saved for this booth.
          </p>
        )}
        <FormError message={logoError} />
      </div>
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
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="relative lg:self-start">
          <section
            ref={areaRef}
            aria-label="Sticker preview"
            className="bg-muted/60 flex h-[28rem] [--canvas-h:calc(24rem-4px)] [scrollbar-gutter:stable] overflow-auto rounded-xl border p-8 lg:h-[calc(100dvh-13rem)] lg:min-h-[32rem] lg:[--canvas-h:calc(max(28rem,calc(100dvh-17rem))-4px)]"
          >
            <div
              aria-label={`Sticker preview, ${template.widthMm} by ${template.heightMm} millimetres`}
              data-sticker-canvas
              data-zoom={zoom.zoom}
              className="relative m-auto shrink-0 bg-white text-black shadow-lg"
              style={{
                aspectRatio: `${template.widthMm} / ${template.heightMm}`,
                containerType: "inline-size",
                width:
                  zoom.canvasWidthPx ??
                  `min(100%, calc(var(--canvas-h) * ${template.widthMm} / ${template.heightMm}))`,
              }}
            >
              <p id="designer-move-hint" className="sr-only">
                Press the arrow keys to move this field by 1 millimetre, or hold
                Shift to move it by 10. Hold Alt or Ctrl with the arrow keys to
                resize it instead: Right and Down grow it, Left and Up shrink
                it. You can also drag the handles around the selected field.
              </p>
              {template.elements
                .filter((element) => !element.hidden)
                .map((element) => (
                  <CanvasElement
                    key={element.id}
                    template={template}
                    printer={printer}
                    element={element}
                    pressed={selectedId === element.id}
                    logoUrls={logoUrls}
                    onKeyDown={(event) => nudge(event, element)}
                    onPointerDown={(event) => dragging.start(event, element)}
                    onPointerMove={dragging.move}
                    onPointerEnd={dragging.end}
                    onSelect={() => setSelectedId(element.id)}
                    onResizeStart={(event, handle) =>
                      resizing.start(event, element, handle)
                    }
                    onResizeMove={resizing.move}
                    onResizeEnd={resizing.end}
                    canRemove={template.elements.length > 1}
                    onChange={(values) => changeElement(element, values)}
                    onRemove={() => removeElement(element)}
                  />
                ))}
            </div>
          </section>
          <ZoomControls
            zoom={zoom.zoom}
            onZoomIn={zoom.zoomIn}
            onZoomOut={zoom.zoomOut}
            onFit={zoom.reset}
          />
        </div>
        <section aria-label="Sticker settings" className="space-y-4">
          <div className="bg-card rounded-xl border p-4 shadow-sm">
            <h2
              className="text-sm font-semibold"
              title="Select a layer, then drag it on the sticker or use the arrow keys. The top layer is in front."
            >
              Layers
            </h2>
            <LayersPanel
              elements={template.elements}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onToggle={toggleLayer}
              onMove={moveElement}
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
                changeElement(selected, values, continuing)
              }
              onRemove={() => removeElement(selected)}
              onAlign={(alignment) =>
                changeElement(
                  selected,
                  alignOnSticker(template, selected, alignment),
                )
              }
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Select a field on the sticker or in the list to edit it.
            </p>
          )}
          <AddFieldCard
            template={template}
            onAdd={(element) => {
              update({
                ...template,
                elements: [...template.elements, element],
              });
              setSelectedId(element.id);
            }}
            logo={
              locationId
                ? {
                    hasLogo: Boolean(logo),
                    uploading,
                    onFile: (file) => void chooseLogo(file),
                    onRemove: () => logo && removeElement(logo),
                  }
                : undefined
            }
          />
          {/* Space is always reserved so a message never pushes the page taller. */}
          <div className="h-[4.5rem] overflow-y-auto">
            {!previewOpen && <FormError message={error} />}
          </div>
        </section>
      </div>
    </div>
  );
}
