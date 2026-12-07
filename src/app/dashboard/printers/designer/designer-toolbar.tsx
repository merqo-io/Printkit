import type { ReactNode } from "react";
import { Button } from "@merqo/ui/primitives";
import { BoothSwitcher, type Booth } from "./booth-switcher";
import { HistoryButtons } from "./history-buttons";
import { PrinterStatusPill } from "./print-status";
import { LogoButton } from "./logo-button";
import { StickerSize } from "./sticker-size";
import type { StickerTemplate } from "@/lib/sticker-template";

function BoothCluster({
  booths,
  locationId,
  divider,
}: {
  booths: Booth[];
  locationId?: string;
  divider: ReactNode;
}) {
  const switcher = booths.length > 1 && locationId;
  if (!switcher && booths.length !== 1) return null;
  return (
    <>
      {switcher ? (
        <BoothSwitcher booths={booths} currentId={locationId} />
      ) : (
        <span data-testid="booth-name" className="text-sm font-medium">
          {booths[0].label}
        </span>
      )}
      {divider}
    </>
  );
}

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
  hasLogo,
  uploading,
  canRemoveLogo,
  onLogoFile,
  onRemoveLogo,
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
  hasLogo: boolean;
  uploading: boolean;
  canRemoveLogo: boolean;
  onLogoFile: (file: File) => void;
  onRemoveLogo: () => void;
}) {
  const divider = (
    <div aria-hidden="true" className="bg-border hidden h-6 w-px lg:block" />
  );
  return (
    <div
      role="toolbar"
      aria-label="Label design"
      className="bg-card flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border px-4 py-3 shadow-sm"
    >
      <BoothCluster booths={booths} locationId={locationId} divider={divider} />
      <StickerSize template={template} onChange={onResize} />
      {canSave && (
        <>
          {divider}
          <PrinterStatusPill
            hasPrinter={hasPrinter}
            offline={printerOffline}
            onCheckAgain={onCheckAgain}
          />
        </>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 lg:ml-auto">
        <div className="flex items-center gap-2">
          {saved && (
            <span role="status" className="text-muted-foreground text-xs">
              Design saved for this booth.
            </span>
          )}
          <HistoryButtons canUndo={canUndo} onUndo={onUndo} onReset={onReset} />
        </div>
        {divider}
        <div className="flex flex-wrap items-center gap-2">
          {canSave && (
            <LogoButton
              hasLogo={hasLogo}
              uploading={uploading}
              canRemove={canRemoveLogo}
              onFile={onLogoFile}
              onRemove={onRemoveLogo}
            />
          )}
          <Button
            type="button"
            variant="outline"
            className="h-9"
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
                className="h-9"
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
              className="h-9"
              aria-label="Save design"
              disabled={saving}
              onClick={onSave}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
