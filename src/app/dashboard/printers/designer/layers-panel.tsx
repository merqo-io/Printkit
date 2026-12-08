"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Lock,
  LockOpen,
  MoreHorizontal,
  Trash2,
  Type,
  type LucideIcon,
} from "lucide-react";
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import {
  deleteBlockedReason,
  elementName,
  layerLabel,
  layerState,
} from "./element-name";

const DRAG_THRESHOLD = 4;
const LONG_PRESS_MS = 250;
// space-y-1 between rows
const ROW_GAP = 4;

interface DragState {
  id: string;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  y: number;
  startScroll: number;
  from: number;
  step: number;
  /** Row midpoints in list content coordinates, captured before any shifting. */
  mids: number[];
  slot: number;
  signature: string;
  active: boolean;
  pressTimer?: number;
  scrollTimer?: number;
}

const elementsSignature = (items: { id: string }[]) =>
  items.map((item) => item.id).join("|");

type Element = StickerTemplate["elements"][number];

const iconButton =
  "hover:bg-muted focus-visible:ring-ring inline-flex size-7 shrink-0 items-center justify-center rounded-md focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:size-10";

// Revealed on hover or focus; always shown on touch, where neither exists.
const reveal =
  "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100";

// Order and remove live in the More menu on touch, where hover-revealed inline
// buttons would not fit one line.
const fineOnly = "pointer-coarse:hidden";

function ToggleButton({
  on,
  label,
  onIcon: OnIcon,
  offIcon: OffIcon,
  onClick,
}: {
  on: boolean;
  label: string;
  onIcon: LucideIcon;
  offIcon: LucideIcon;
  onClick: () => void;
}) {
  const Icon = on ? OnIcon : OffIcon;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={iconButton}
    >
      <Icon aria-hidden="true" className="size-4" />
    </button>
  );
}

/**
 * Canva-style layer list: front layer first, so the list is the element array
 * reversed. Reordering is by dragging a row, by the forward/backward buttons, or by
 * Alt+Up/Down on a row.
 */
export function LayersPanel({
  elements,
  selectedId,
  onSelect,
  onToggle,
  onMove,
  onRemove,
}: {
  elements: Element[];
  selectedId: string;
  onSelect: (id: string) => void;
  onToggle: (id: string, key: "hidden" | "locked") => void;
  /** `toIndex` is a position in the elements array, where the last item is the front. */
  onMove: (id: string, toIndex: number) => void;
  onRemove: (element: Element) => void;
}) {
  const allHidden = elements.every((element) => element.hidden);
  const rows = elements.map((element, index) => ({ element, index })).reverse();
  const hintId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  // Insertion slot 0..rows (before row `slot`) and the pointer's vertical travel.
  const [slot, setSlot] = useState<number | null>(null);
  const [offset, setOffset] = useState(0);
  // Render-safe copy of the drag geometry (the ref is not readable in render).
  const [meta, setMeta] = useState<{ from: number; step: number } | null>(null);
  const drag = useRef<DragState | null>(null);
  const suppressClick = useRef(false);

  const clearTimers = useCallback(() => {
    const current = drag.current;
    if (current?.pressTimer) window.clearTimeout(current.pressTimer);
    if (current?.scrollTimer) window.clearInterval(current.scrollTimer);
  }, []);

  const stopDrag = useCallback(() => {
    clearTimers();
    drag.current = null;
    setDraggingId(null);
    setSlot(null);
    setOffset(0);
    setMeta(null);
  }, [clearTimers]);

  useEffect(() => {
    if (!draggingId) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      stopDrag();
    };
    // touch-action is read when the touch starts, so a drag begun after a
    // long-press still needs the browser's scroll gesture cancelled here.
    const onTouchMove = (event: TouchEvent) => event.preventDefault();
    window.addEventListener("keydown", onKey);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, [draggingId, stopDrag]);

  useEffect(() => clearTimers, [clearTimers]);

  function slotAt(state: DragState, y: number) {
    const list = listRef.current;
    if (!list) return state.slot;
    const content = y - list.getBoundingClientRect().top + list.scrollTop;
    return state.mids.filter((mid) => content > mid).length;
  }

  function activate(state: DragState, target: HTMLElement) {
    if (state.active) return;
    state.active = true;
    if (state.pressTimer) window.clearTimeout(state.pressTimer);
    target.setPointerCapture?.(state.pointerId);
    setDraggingId(state.id);
    setMeta({ from: state.from, step: state.step });
    setSlot(state.slot);
    // The list scrolls inside a max height, so near an edge it keeps scrolling
    // even while the pointer is held still.
    state.scrollTimer = window.setInterval(() => {
      const list = listRef.current;
      if (!list) return;
      const rect = list.getBoundingClientRect();
      const edge = 32;
      let delta = 0;
      if (state.y < rect.top + edge)
        delta = -Math.ceil((rect.top + edge - state.y) / 4);
      else if (state.y > rect.bottom - edge)
        delta = Math.ceil((state.y - (rect.bottom - edge)) / 4);
      if (!delta) return;
      list.scrollTop += delta;
      state.slot = slotAt(state, state.y);
      setSlot(state.slot);
      setOffset(state.y - state.startY + list.scrollTop - state.startScroll);
    }, 16);
  }

  function pressRow(event: PointerEvent<HTMLElement>, id: string) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (drag.current?.active) return;
    suppressClick.current = false;
    // Eye, lock, delete and the order buttons keep their own click behaviour.
    const control = (event.target as HTMLElement).closest("button");
    if (control && !control.hasAttribute("data-layer-select")) return;
    const list = listRef.current;
    if (!list) return;
    clearTimers();
    const listTop = list.getBoundingClientRect().top;
    const rects = Array.from(
      list.querySelectorAll<HTMLElement>("[data-layer-id]"),
    ).map((item) => item.getBoundingClientRect());
    const from = rows.findIndex(({ element }) => element.id === id);
    const target = event.currentTarget;
    const state: DragState = {
      id,
      pointerId: event.pointerId,
      touch: event.pointerType === "touch",
      startX: event.clientX,
      startY: event.clientY,
      y: event.clientY,
      startScroll: list.scrollTop,
      from,
      step: rects[from] ? rects[from].height + ROW_GAP : 0,
      mids: rects.map(
        (rect) => rect.top - listTop + list.scrollTop + rect.height / 2,
      ),
      slot: from,
      signature: elementsSignature(elements),
      active: false,
    };
    drag.current = state;
    if (state.touch)
      state.pressTimer = window.setTimeout(
        () => activate(state, target),
        LONG_PRESS_MS,
      );
  }

  function moveRow(event: PointerEvent<HTMLElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    state.y = event.clientY;
    if (!state.active) {
      const moved = Math.hypot(
        event.clientX - state.startX,
        event.clientY - state.startY,
      );
      if (moved <= DRAG_THRESHOLD) return;
      // A touch that moves before the long-press fires is a scroll swipe.
      if (state.touch) return stopDrag();
      activate(state, event.currentTarget);
    }
    state.slot = slotAt(state, event.clientY);
    setSlot(state.slot);
    const list = listRef.current;
    setOffset(
      event.clientY -
        state.startY +
        (list ? list.scrollTop - state.startScroll : 0),
    );
  }

  function releaseRow(event: PointerEvent<HTMLElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const to = state.slot > state.from ? state.slot - 1 : state.slot;
    const commit =
      state.active && event.type === "pointerup" && to !== state.from;
    const id = state.id;
    const unchanged = state.signature === elementsSignature(elements);
    // Only a real release after movement is followed by a click to swallow;
    // the timeout clears the flag when the browser dispatches none.
    if (state.active && event.type === "pointerup") {
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
    stopDrag();
    // The row geometry is stale if the layers changed mid-drag (Undo, delete).
    // Rows are the elements reversed, so a row position maps back to an array index.
    if (commit && unchanged) onMove(id, rows.length - 1 - to);
  }

  // Vertical offset of a row: the dragged one follows the pointer, the others
  // shift to open a gap at the landing position.
  function rowTransform(id: string, row: number) {
    if (!draggingId || !meta || slot === null) return undefined;
    if (id === draggingId) return `translateY(${offset}px) scale(1.02)`;
    const to = slot > meta.from ? slot - 1 : slot;
    let shift = 0;
    if (row > meta.from && row <= to) shift = -meta.step;
    else if (row < meta.from && row >= to) shift = meta.step;
    return `translateY(${shift}px)`;
  }

  function rowKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!event.altKey) return;
    const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const id = elements[index].id;
    onMove(id, index + step);
    // A reordered row is re-inserted in the DOM, which drops keyboard focus.
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          `[data-layer-id="${id}"] [data-layer-select]`,
        )
        ?.focus(),
    );
  }

  return (
    <>
      {allHidden && (
        <p role="alert" className="mt-3 text-xs text-amber-700">
          All layers are hidden; the label will print blank.
        </p>
      )}
      <span id={hintId} className="sr-only">
        Drag, or press Alt+Up/Down
      </span>
      <ul
        ref={listRef}
        aria-label="Layers"
        className="mt-3 max-h-80 space-y-1 overflow-y-auto pr-1 lg:max-h-none lg:overflow-visible"
      >
        {rows.map(({ element, index }, row) => {
          const name = layerLabel(element);
          const removeReason = deleteBlockedReason(element, elements.length);
          const selected = selectedId === element.id;
          const Icon = element.kind === "logo" ? ImageIcon : Type;
          return (
            <li
              key={element.id}
              data-layer-id={element.id}
              onPointerDown={(event) => pressRow(event, element.id)}
              onPointerMove={moveRow}
              onPointerUp={releaseRow}
              onPointerCancel={releaseRow}
              onClick={(event) => {
                if (!(event.target as HTMLElement).closest("button"))
                  onSelect(element.id);
              }}
              onClickCapture={(event) => {
                if (!suppressClick.current) return;
                suppressClick.current = false;
                event.stopPropagation();
              }}
              style={{ transform: rowTransform(element.id, row) }}
              className={cn(
                "group relative flex select-none items-center gap-x-1 rounded-md border border-transparent px-1",
                draggingId ? "touch-none" : "touch-pan-y",
                selected && "bg-muted border-foreground/40",
                draggingId === element.id
                  ? "bg-background z-20 shadow-lg"
                  : "transition-transform duration-150 motion-reduce:transition-none",
              )}
            >
              <GripVertical
                aria-hidden="true"
                className="text-muted-foreground size-4 shrink-0 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100"
              />
              <button
                type="button"
                data-layer-select
                aria-describedby={hintId}
                aria-pressed={selected}
                onClick={() => onSelect(element.id)}
                onKeyDown={(event) => rowKey(event, index)}
                className={cn(
                  "focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-2 rounded-md py-1.5 text-left text-sm focus-visible:ring-2 pointer-coarse:min-h-10",
                  selected && "font-semibold",
                  element.hidden && "opacity-50",
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="sr-only">
                  {name}
                  {layerState(element)}
                </span>
                <span aria-hidden="true" className="shrink-0">
                  {elementName(element)}
                </span>
                {element.kind === "text" && (
                  <span
                    aria-hidden="true"
                    className="text-muted-foreground truncate font-normal"
                  >
                    {element.text}
                  </span>
                )}
              </button>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label={`Bring ${name} forward`}
                  title="Bring forward (Alt+Up)"
                  disabled={index === elements.length - 1}
                  onClick={() => onMove(element.id, index + 1)}
                  className={cn(iconButton, reveal, fineOnly)}
                >
                  <ChevronUp aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Send ${name} backward`}
                  title="Send backward (Alt+Down)"
                  disabled={index === 0}
                  onClick={() => onMove(element.id, index - 1)}
                  className={cn(iconButton, reveal, fineOnly)}
                >
                  <ChevronDown aria-hidden="true" className="size-4" />
                </button>
                <ToggleButton
                  on={Boolean(element.hidden)}
                  label={element.hidden ? `Show ${name}` : `Hide ${name}`}
                  onIcon={EyeOff}
                  offIcon={Eye}
                  onClick={() => onToggle(element.id, "hidden")}
                />
                <ToggleButton
                  on={Boolean(element.locked)}
                  label={element.locked ? `Unlock ${name}` : `Lock ${name}`}
                  onIcon={Lock}
                  offIcon={LockOpen}
                  onClick={() => onToggle(element.id, "locked")}
                />
                <button
                  type="button"
                  aria-label={`Remove ${name}`}
                  title={removeReason || `Remove ${name}`}
                  aria-describedby={
                    removeReason ? `${element.id}-blocked` : undefined
                  }
                  disabled={Boolean(removeReason)}
                  onClick={() => onRemove(element)}
                  className={cn(iconButton, reveal, fineOnly)}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={`More actions for ${name}`}
                      className={cn(
                        iconButton,
                        "hidden pointer-coarse:inline-flex",
                      )}
                    >
                      <MoreHorizontal aria-hidden="true" className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  {/* Portaled content still bubbles React events to the row, which would start a drag or select it. */}
                  <DropdownMenuContent
                    align="end"
                    className="min-w-44"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <DropdownMenuItem
                      className="pointer-coarse:h-11"
                      disabled={index === elements.length - 1}
                      onSelect={() => onMove(element.id, index + 1)}
                    >
                      <ChevronUp aria-hidden="true" className="size-4" />
                      Bring forward
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="pointer-coarse:h-11"
                      disabled={index === 0}
                      onSelect={() => onMove(element.id, index - 1)}
                    >
                      <ChevronDown aria-hidden="true" className="size-4" />
                      Send backward
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="pointer-coarse:h-11"
                      disabled={Boolean(removeReason)}
                      onSelect={() => onRemove(element)}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                      Remove
                      {removeReason && (
                        <span className="text-muted-foreground ml-1 text-xs">
                          ({removeReason})
                        </span>
                      )}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                {removeReason && (
                  <span id={`${element.id}-blocked`} className="sr-only">
                    {removeReason}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
