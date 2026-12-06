import { Button } from "@merqo/ui/primitives";
import { BoothSwitcher, type Booth } from "./booth-switcher";
import { HistoryButtons } from "./history-buttons";
import { PrinterStatusPill } from "./print-status";
import { StickerSize } from "./sticker-size";
import type { StickerTemplate } from "@/lib/sticker-template";

export function DesignerToolbar({
  template,
  onResize,
  booths,
  locationId,
  canSave,
  saving,
  saved,
  rendering,
  printing,
  printDisabled,
  printBlocker,
  printerOffline,
  hasPrinter,
  onCheckAgain,
  canUndo,
  onUndo,
  onReset,
  onSave,
  onRender,
  onPrint,
}: {
  template: StickerTemplate;
  onResize: (value: StickerTemplate) => void;
  booths: Booth[];
  locationId?: string;
  canSave: boolean;
  saving: boolean;
  saved: boolean;
  rendering: boolean;
  printing: boolean;
  printDisabled: boolean;
  printBlocker: string;
  printerOffline: boolean;
  hasPrinter: boolean;
  onCheckAgain?: () => void;
  canUndo: boolean;
  onUndo: () => void;
  onReset: () => void;
  onSave: () => void;
  onRender: () => void;
  onPrint: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Label design"
      className="bg-card flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-3 py-2 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-3">
        {booths.length > 1 && locationId && (
          <BoothSwitcher booths={booths} currentId={locationId} />
        )}
        {booths.length === 1 && (
          <span data-testid="booth-name" className="text-sm font-medium">
            {booths[0].label}
          </span>
        )}
        <StickerSize template={template} onChange={onResize} />
        {canSave && (
          <PrinterStatusPill
            hasPrinter={hasPrinter}
            offline={printerOffline}
            onCheckAgain={onCheckAgain}
          />
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {saved && (
          <span role="status" className="text-muted-foreground text-xs">
            Design saved for this booth.
          </span>
        )}
        <HistoryButtons canUndo={canUndo} onUndo={onUndo} onReset={onReset} />
        <Button
          type="button"
          variant="outline"
          aria-label="Render print preview"
          onClick={onRender}
          disabled={rendering}
        >
          {rendering ? "Rendering…" : "Preview"}
        </Button>
        {canSave && (
          <span title={printBlocker || undefined}>
            <Button
              type="button"
              variant="outline"
              aria-label="Print test label"
              onClick={onPrint}
              disabled={printing || saving || printDisabled}
              aria-describedby="designer-print-status"
            >
              {printing ? "Sending…" : "Print test"}
            </Button>
          </span>
        )}
        {canSave && (
          <Button
            type="button"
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
