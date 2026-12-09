import { Eye, Printer } from "lucide-react";
import { Button } from "@merqo/ui/primitives";
import { HistoryButtons } from "./history-buttons";
import { StickerSize } from "./sticker-size";
import type { StickerTemplate } from "@/lib/sticker-template";
import type { DesignerPrinter } from "./designer-printer";

export function DesignerToolbar({
  template,
  onResize,
  canSave,
  printer,
  onMatch,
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
  phone = false,
}: {
  template: StickerTemplate;
  onResize: (value: StickerTemplate) => void;
  canSave: boolean;
  printer?: DesignerPrinter;
  onMatch?: () => void;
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
  /** Phones keep only Undo, Reset and Save here; size, Preview and Print live in the bottom bar. */
  phone?: boolean;
}) {
  if (phone) {
    return (
      <div
        role="toolbar"
        aria-label="Label design"
        className="bg-card flex min-w-0 shrink-0 items-center gap-2 rounded-xl border px-3 py-2 shadow-sm"
      >
        <HistoryButtons
          labelled
          canUndo={canUndo}
          onUndo={onUndo}
          onReset={onReset}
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
      <StickerSize
        template={template}
        onChange={onResize}
        printer={printer}
        onMatch={onMatch}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-1 sm:flex-1 sm:basis-96 sm:gap-2">
        {divider}
        <HistoryButtons canUndo={canUndo} onUndo={onUndo} onReset={onReset} />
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
