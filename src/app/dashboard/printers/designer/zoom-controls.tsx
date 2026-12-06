import { Maximize, Minus, Plus } from "lucide-react";
import { MAX_ZOOM, MIN_ZOOM } from "./canvas-zoom";

const buttonClass =
  "hover:bg-muted text-foreground inline-flex size-8 items-center justify-center rounded-full disabled:opacity-40 pointer-coarse:size-11";

export function ZoomControls({
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
}: {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Zoom"
      className="bg-card absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border px-1.5 py-1 shadow-md"
    >
      <button
        type="button"
        aria-label="Zoom out"
        className={buttonClass}
        disabled={zoom <= MIN_ZOOM}
        onClick={onZoomOut}
      >
        <Minus aria-hidden="true" className="size-4" />
      </button>
      <span
        data-testid="zoom-readout"
        className="w-12 text-center text-sm tabular-nums"
      >
        {Math.round(zoom * 100)}%
      </span>
      <button
        type="button"
        aria-label="Zoom in"
        className={buttonClass}
        disabled={zoom >= MAX_ZOOM}
        onClick={onZoomIn}
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
      <button
        type="button"
        aria-label="Fit to screen"
        title="Fit to screen"
        className={buttonClass}
        onClick={onFit}
      >
        <Maximize aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
