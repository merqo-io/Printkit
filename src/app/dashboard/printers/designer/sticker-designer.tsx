"use client";

import Image from "next/image";
import { FormError } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { PositionPanel } from "./position-panel";
import { PrintStatus, type PrintOutcome } from "./print-status";
import { sendTestPrint } from "../actions";
import { saveStickerDesign } from "./actions";
import { StickerSize } from "./sticker-size";
import { PrinterFitNotice, type DesignerPrinter } from "./printer-fit-notice";
import { AddFieldButtons } from "./add-field-buttons";
import { arrowDelta, clampPosition, type DragState } from "./sticker-move";
import { names } from "./sticker-content";
import {
  discardLogo,
  ElementFace,
  LogoPanel,
  newLogoElement,
  uploadLogo,
} from "./logo-panel";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  defaultStickerTemplate,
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
  const start = initialTemplate ?? defaultStickerTemplate;
  const [template, setTemplate] = useState<StickerTemplate>(start);
  const [selectedId, setSelectedId] = useState(start.elements[0].id);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<StickerTemplate[]>([]);
  const [rendered, setRendered] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printOutcome, setPrintOutcome] = useState<PrintOutcome>(null);
  const previewVersion = useRef(0);
  const editVersion = useRef(0);
  const renderedUrl = useRef<string | null>(null);
  const previewPanel = useRef<HTMLDivElement>(null);
  // Revoked by hand rather than in an effect on `rendered`: a strict-mode
  // effect replay would free the URL while the image is still showing it.
  const showRendered = (url: string | null) => {
    if (renderedUrl.current) URL.revokeObjectURL(renderedUrl.current);
    renderedUrl.current = url;
    setRendered(url);
  };
  useEffect(
    () => () => {
      if (renderedUrl.current) URL.revokeObjectURL(renderedUrl.current);
    },
    [],
  );
  useEffect(() => {
    if (rendered) previewPanel.current?.scrollIntoView?.({ block: "nearest" });
  }, [rendered]);
  const drag = useRef<DragState | null>(null);
  const selected = template.elements.find(
    (element) => element.id === selectedId,
  );

  function update(next: StickerTemplate) {
    const result = stickerTemplateSchema.safeParse(next);
    if (!result.success) {
      setError(
        "The label or a field extends outside the printable margins. Adjust the field or use a larger label.",
      );
      return;
    }
    invalidate();
    setRendering(false);
    setError("");
    setHistory((items) => [...items.slice(-19), template]);
    setTemplate(result.data);
  }

  // Any edit makes an in-flight or finished preview and the saved status stale.
  function invalidate() {
    previewVersion.current += 1;
    editVersion.current += 1;
    showRendered(null);
    setSaved(false);
    setDirty(true);
    setPrintOutcome(null);
  }

  async function renderPreview() {
    const version = ++previewVersion.current;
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

  // Returns whether the saved design now matches what is on screen.
  async function save(): Promise<boolean> {
    if (!locationId) return false;
    setSaving(true);
    setSaved(false);
    const version = editVersion.current;
    const result = await saveStickerDesign(locationId, template).catch(() => ({
      ok: false as const,
      error: "Could not save your design. Please try again.",
    }));
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    if (version !== editVersion.current) return false;
    setSaved(true);
    setDirty(false);
    return true;
  }

  async function printTest() {
    if (!locationId || printing) return;
    setPrinting(true);
    setPrintOutcome(null);
    try {
      if (dirty && !(await save())) return;
      const result = await sendTestPrint(locationId);
      setPrintOutcome(
        result.ok
          ? {
              tone: "ok",
              text: result.offline
                ? "Test label queued. It will print when the printer is back online."
                : "Test label sent. It should print in a few seconds.",
            }
          : {
              tone: "error",
              text: result.error,
              upgradeUrl: result.upgradeUrl,
            },
      );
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

  function updateElement(id: string, values: Partial<Element>) {
    update({
      ...template,
      elements: template.elements.map((element) =>
        element.id === id ? ({ ...element, ...values } as Element) : element,
      ),
    });
  }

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
  // the same printable area.
  function nudge(event: KeyboardEvent<HTMLButtonElement>, element: Element) {
    const [dx, dy] = arrowDelta(event.key, event.shiftKey);
    if (!dx && !dy) return;
    event.preventDefault();
    setSelectedId(element.id);
    const { xMm, yMm } = clampPosition(
      template,
      element,
      element.xMm + dx,
      element.yMm + dy,
    );
    if (xMm === element.xMm && yMm === element.yMm) return;
    updateElement(element.id, { xMm, yMm });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        {locationId && (
          <Button type="button" disabled={saving} onClick={() => void save()}>
            {saving ? "Saving…" : "Save design"}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={renderPreview}
          disabled={rendering}
        >
          {rendering ? "Rendering…" : "Render print preview"}
        </Button>
        {locationId && (
          <Button
            type="button"
            variant="outline"
            onClick={() => void printTest()}
            disabled={printing || saving || Boolean(printBlocker)}
            aria-describedby="designer-print-status"
          >
            {printing ? "Sending…" : "Print test label"}
          </Button>
        )}
        {saved && (
          <span role="status" className="text-sm">
            Design saved for this booth.
          </span>
        )}
      </div>
      <PrintStatus
        blocker={locationId ? printBlocker : ""}
        outcome={printOutcome}
      />
      {rendered && (
        <div ref={previewPanel} className="bg-muted rounded-lg p-4">
          <p className="mb-3 text-sm font-medium">Rendered print preview</p>
          <Image
            unoptimized
            src={rendered}
            width={320}
            height={Math.max(
              1,
              Math.round((320 * template.heightMm) / template.widthMm),
            )}
            alt="Rendered sample sticker"
            className="h-auto max-w-full bg-white [image-rendering:pixelated]"
          />
        </div>
      )}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <section
          aria-label="Sticker preview"
          className="bg-muted flex min-h-[32rem] items-center justify-center overflow-auto rounded-xl p-6"
        >
          <div
            aria-label={`Sticker preview, ${template.widthMm} by ${template.heightMm} millimetres`}
            className="relative w-full max-w-[320px] overflow-hidden bg-white text-black shadow-md"
            style={{
              aspectRatio: `${template.widthMm} / ${template.heightMm}`,
              containerType: "inline-size",
            }}
          >
            <p id="designer-move-hint" className="sr-only">
              Press the arrow keys to move this field by 1 millimetre, or hold
              Shift to move it by 10.
            </p>
            {template.elements.map((element) => (
              <button
                key={element.id}
                type="button"
                aria-label={`Select ${element.kind === "field" ? names[element.field] : "logo"}`}
                aria-describedby="designer-move-hint"
                aria-pressed={selectedId === element.id}
                onKeyDown={(event) => nudge(event, element)}
                onPointerDown={(event) => startDrag(event, element)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onLostPointerCapture={endDrag}
                onClick={() => setSelectedId(element.id)}
                className="absolute cursor-move touch-none overflow-hidden whitespace-pre-line border border-transparent leading-tight outline-ring focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:border-current"
                style={{
                  left: `${(100 * element.xMm) / template.widthMm}%`,
                  top: `${(100 * element.yMm) / template.heightMm}%`,
                  width: `${(100 * element.widthMm) / template.widthMm}%`,
                  height: `${(100 * element.heightMm) / template.heightMm}%`,
                  fontSize:
                    element.kind === "field"
                      ? `${(100 * element.fontSizeMm) / template.widthMm}cqw`
                      : "12px",
                  fontWeight:
                    element.kind === "field" && element.bold ? 700 : 400,
                  textAlign:
                    element.kind === "field" ? element.align : "center",
                }}
              >
                <ElementFace element={element} logoUrls={logoUrls} />
              </button>
            ))}
          </div>
        </section>
        <section aria-label="Sticker settings" className="space-y-6">
          <PrinterFitNotice printer={printer} template={template} />
          <StickerSize template={template} onChange={update} />
          <div>
            <h2 className="text-base font-semibold">Fields</h2>
            <p className="text-muted-foreground text-sm">
              Select a field, then drag it on the sticker or use the arrow keys.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {template.elements.map((element) => (
                <Button
                  key={element.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={selectedId === element.id}
                  onClick={() => setSelectedId(element.id)}
                  className="aria-pressed:border-foreground aria-pressed:font-semibold"
                >
                  {element.kind === "field" ? names[element.field] : "Logo"}
                </Button>
              ))}
            </div>
          </div>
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
          {selected && (
            <PositionPanel
              selected={selected}
              canRemove={template.elements.length > 1}
              onChange={(values) => updateElement(selected.id, values)}
              onRemove={() => {
                const elements = template.elements.filter(
                  (element) => element.id !== selected.id,
                );
                update({ ...template, elements });
                setSelectedId(elements[0].id);
                if (selected.kind === "logo" && locationId)
                  discardLogo(locationId, selected.path, forgetLogoUrl);
              }}
            />
          )}
          <FormError message={error} />
          <Button
            type="button"
            variant="outline"
            disabled={!history.length}
            className="mr-2"
            onClick={() => {
              const previous = history[history.length - 1];
              if (previous) {
                invalidate();
                setTemplate(previous);
                setSelectedId(previous.elements[0].id);
                setHistory((items) => items.slice(0, -1));
                setError("");
              }
            }}
          >
            Undo
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              invalidate();
              setRendering(false);
              setHistory((items) => [...items.slice(-19), template]);
              setTemplate(defaultStickerTemplate);
              setSelectedId(defaultStickerTemplate.elements[0].id);
              setError("");
            }}
          >
            Reset preview
          </Button>
        </section>
      </div>
    </div>
  );
}
