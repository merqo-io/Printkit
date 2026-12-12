import type { CSSProperties, PointerEvent } from "react";
import type { ResizeHandle } from "./sticker-move";

const handles: { id: ResizeHandle; place: string }[] = [
  { id: "nw", place: "left-0 top-0 cursor-nwse-resize" },
  { id: "n", place: "left-1/2 top-0 cursor-ns-resize" },
  { id: "ne", place: "left-full top-0 cursor-nesw-resize" },
  { id: "e", place: "left-full top-1/2 cursor-ew-resize" },
  { id: "se", place: "left-full top-full cursor-nwse-resize" },
  { id: "s", place: "left-1/2 top-full cursor-ns-resize" },
  { id: "sw", place: "left-0 top-full cursor-nesw-resize" },
  { id: "w", place: "left-0 top-1/2 cursor-ew-resize" },
];

/** Sibling of the element button so the handles never take the body's move-drag; the frame ignores the pointer and only the handles receive it. */
export function ResizeFrame({
  style,
  onResizeStart,
  onResizeMove,
  onResizeEnd,
}: {
  style: CSSProperties;
  onResizeStart: (
    event: PointerEvent<HTMLElement>,
    handle: ResizeHandle,
  ) => void;
  onResizeMove: (event: PointerEvent<HTMLElement>) => void;
  onResizeEnd: () => void;
}) {
  return (
    <div
      data-resize-frame
      className="pointer-events-none absolute z-10"
      style={style}
    >
      {handles.map(({ id, place }) => (
        <span
          key={id}
          data-resize-handle={id}
          aria-hidden="true"
          onPointerDown={(event) => onResizeStart(event, id)}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeEnd}
          onPointerCancel={onResizeEnd}
          onLostPointerCapture={onResizeEnd}
          className={`pointer-events-auto absolute size-2.5 -translate-x-1/2 -translate-y-1/2 touch-none rounded-sm border border-blue-600 bg-white pointer-coarse:size-4 ${place}`}
        />
      ))}
    </div>
  );
}
