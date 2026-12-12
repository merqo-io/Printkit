import { useId } from "react";
import { Eye, Printer, ScanLine, Type } from "lucide-react";
import { Button } from "@merqo/ui/primitives";
import { HistoryButtons } from "./history-buttons";
import { StickerSize } from "./sticker-size";
import type { StickerTemplate } from "@/lib/sticker-template";
import type { DesignerPrinter } from "./designer-printer";
import { isTextFull, textFullReason } from "./add-field-elements";

export function DesignerToolbar({
  template,
  onResize,
  canSave,
  printer,
  saving,
  rendering,
  printing,
  printDisabled,
  printBlocker,
  canUndo,
  onUndo,
  onReset,
  onSave,
  onRender,
  onPrint,
  printPreview,
  onTogglePrintPreview,
  onAddText,
  phone = false,
}: {
  template: StickerTemplate;
  onResize: (value: StickerTemplate) => void;
  canSave: boolean;
  printer?: DesignerPrinter;
  saving: boolean;
  rendering: boolean;
  printing: boolean;
  printDisabled: boolean;
  printBlocker: string;
  canUndo: boolean;
  onUndo: () => void;
  onReset: () => void;
  onSave: () => void;
  onRender: () => void;
  onPrint: () => void;
  /** True while the canvas shows the 1-bit result instead of the picked colours. */
  printPreview: boolean;
  onTogglePrintPreview: () => void;
  onAddText: () => void;
  /** Phones keep only Undo, Reset and Save here; size, Preview and Print live in the bottom bar. */
  phone?: boolean;
}) {
  if (phone) {
    return (
      <div
        role="toolbar"
        aria-label="Label design"
        className="flex min-w-0 shrink-0 items-center gap-2"
      >
        <HistoryButtons
          labelled
          canUndo={canUndo}
          onUndo={onUndo}
          onReset={onReset}
        />
        <ShowAsPrintedToggle
          on={printPreview}
          onToggle={onTogglePrintPreview}
          stacked
        />
        {canSave && (
          <Button
            type="button"
            className="ml-auto h-11"
            aria-label="Save design"
            disabled={saving}
            onClick={onSave}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        )}
      </div>
    );
  }
  const divider = (
    <div aria-hidden="true" className="bg-border hidden h-6 w-px sm:block" />
  );
  // Editing actions only; booth and printer status live in the page header. Below sm the size is
  // one row and the actions another, from sm everything shares one row and wraps rather than clips.
  return (
    <div
      role="toolbar"
      aria-label="Label design"
      className="bg-card flex min-w-0 shrink-0 flex-col gap-3 rounded-xl border px-3 py-3 shadow-sm sm:flex-row sm:flex-wrap sm:items-start sm:gap-x-4 sm:px-4"
    >
      <StickerSize template={template} onChange={onResize} printer={printer} />
      <div className="flex min-w-0 flex-wrap items-center gap-1 sm:flex-1 sm:basis-96 sm:gap-2">
        {divider}
        <HistoryButtons canUndo={canUndo} onUndo={onUndo} onReset={onReset} />
        {divider}
        <AddTextButton full={isTextFull(template)} onAdd={onAddText} />
        <ShowAsPrintedToggle
          on={printPreview}
          onToggle={onTogglePrintPreview}
        />
        {divider}
        <Button
          type="button"
          variant="outline"
          className="h-9 max-sm:w-9 max-sm:px-0 pointer-coarse:h-11 max-sm:pointer-coarse:w-11"
          aria-label="Render print preview"
          title="Preview the printed label"
          onClick={onRender}
          disabled={rendering}
        >
          <Eye aria-hidden="true" className="size-4" />
          <span className="max-sm:sr-only">
            {rendering ? "Rendering…" : "Preview"}
          </span>
        </Button>
        {canSave && (
          <span title={printBlocker || "Send a test label to the printer"}>
            <Button
              type="button"
              variant="outline"
              className="h-9 max-sm:w-9 max-sm:px-0 pointer-coarse:h-11 max-sm:pointer-coarse:w-11"
              aria-label="Print test label"
              onClick={onPrint}
              disabled={printing || saving || printDisabled}
              aria-describedby="designer-print-status"
            >
              <Printer aria-hidden="true" className="size-4" />
              <span className="max-sm:sr-only">
                {printing ? "Sending…" : "Print test"}
              </span>
            </Button>
          </span>
        )}
        {canSave && (
          <Button
            type="button"
            className="ml-auto h-9 pointer-coarse:h-11"
            aria-label="Save design"
            disabled={saving}
            onClick={onSave}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        )}
      </div>
    </div>
  );
}

function ShowAsPrintedToggle({
  on,
  onToggle,
  stacked = false,
}: {
  on: boolean;
  onToggle: () => void;
  /** Phones write a short name under the icon, since touch screens have no tooltips. */
  stacked?: boolean;
}) {
  return (
    <Button
      type="button"
      variant={on ? "secondary" : "outline"}
      className={
        stacked
          ? "h-11 min-w-12 flex-col gap-0.5 px-2"
          : "h-9 max-sm:w-9 max-sm:px-0 pointer-coarse:h-11 max-sm:pointer-coarse:w-11"
      }
      aria-pressed={on}
      aria-label="Show as printed"
      title="Show the canvas in black and white, as it will print"
      onClick={onToggle}
    >
      <ScanLine aria-hidden="true" className="size-4" />
      {stacked ? (
        <span className="text-[11px] leading-none">As printed</span>
      ) : (
        <span className="max-sm:sr-only">Show as printed</span>
      )}
    </Button>
  );
}

function AddTextButton({ full, onAdd }: { full: boolean; onAdd: () => void }) {
  const reasonId = useId();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-9 max-sm:w-9 max-sm:px-0 pointer-coarse:h-11 max-sm:pointer-coarse:w-11"
        aria-disabled={full || undefined}
        aria-describedby={reasonId}
        title={full ? textFullReason : "Add your own text"}
        onClick={() => !full && onAdd()}
      >
        <Type aria-hidden="true" className="size-4" />
        <span className="max-sm:sr-only">Add text</span>
      </Button>
      <span id={reasonId} className="sr-only">
        {full ? textFullReason : ""}
      </span>
    </>
  );
}
