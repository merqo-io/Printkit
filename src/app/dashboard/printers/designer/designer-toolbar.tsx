import { useSyncExternalStore, type ReactNode } from "react";
import { Eye, Printer } from "lucide-react";
import { Button } from "@merqo/ui/primitives";
import { BoothSwitcher, type Booth } from "./booth-switcher";
import { HistoryButtons } from "./history-buttons";
import { PrinterStatusPill } from "./print-status";
import { LogoButton } from "./logo-button";
import { StickerSize } from "./sticker-size";
import type { StickerTemplate } from "@/lib/sticker-template";

const WIDE = "(min-width: 1024px)";

function subscribeWide(notify: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

function useWideToolbar() {
  return useSyncExternalStore(
    subscribeWide,
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia(WIDE).matches,
    () => false,
  );
}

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
  const wide = useWideToolbar();
  const divider = (
    <div aria-hidden="true" className="bg-border hidden h-6 w-px lg:block" />
  );
  const pill = canSave && (
    <PrinterStatusPill
      hasPrinter={hasPrinter}
      offline={printerOffline}
      onCheckAgain={onCheckAgain}
    />
  );
  // On phones the pill sits beside the size inputs; from lg it belongs to the output group. One
  // instance is rendered so there is a single status region and DOM order follows visual order.
  return (
    <div
      role="toolbar"
      aria-label="Label design"
      className="bg-card flex flex-col gap-3 rounded-xl border px-3 py-3 shadow-sm sm:px-4 lg:flex-row lg:items-center lg:gap-4"
    >
      <div className="flex items-center justify-between gap-2 lg:contents">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden sm:gap-3 lg:flex-none lg:gap-4">
          <BoothCluster
            booths={booths}
            locationId={locationId}
            divider={divider}
          />
          <StickerSize template={template} onChange={onResize} />
        </div>
        {!wide && pill}
      </div>
      <div className="flex items-center gap-1 sm:gap-2 lg:contents">
        {divider}
        <HistoryButtons canUndo={canUndo} onUndo={onUndo} onReset={onReset} />
        {canSave && (
          <>
            {divider}
            <LogoButton
              hasLogo={hasLogo}
              uploading={uploading}
              canRemove={canRemoveLogo}
              onFile={onLogoFile}
              onRemove={onRemoveLogo}
            />
          </>
        )}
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
        {wide && pill}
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
