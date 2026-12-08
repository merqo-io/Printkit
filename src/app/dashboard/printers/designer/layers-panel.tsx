"use client";

import { useState, type KeyboardEvent } from "react";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  LockOpen,
  Trash2,
  Type,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import {
  deleteBlockedReason,
  elementName,
  layerLabel,
  layerState,
} from "./element-name";

type Element = StickerTemplate["elements"][number];

const iconButton =
  "hover:bg-muted focus-visible:ring-ring inline-flex size-7 shrink-0 items-center justify-center rounded-md focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-40 pointer-coarse:size-11";

// Revealed on hover or focus; always shown on touch, where neither exists.
const reveal =
  "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100";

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
 * reversed. Reordering is by drag, by the forward/backward buttons, or by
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
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const allHidden = elements.every((element) => element.hidden);
  const rows = elements.map((element, index) => ({ element, index })).reverse();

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
      <ul
        aria-label="Layers"
        className="mt-3 max-h-64 space-y-1 overflow-y-auto pr-1"
      >
        {rows.map(({ element, index }) => {
          const name = layerLabel(element);
          const removeReason = deleteBlockedReason(element, elements.length);
          const selected = selectedId === element.id;
          const Icon = element.kind === "logo" ? ImageIcon : Type;
          return (
            <li
              key={element.id}
              draggable
              data-layer-id={element.id}
              onDragStart={(event) => {
                setDraggingId(element.id);
                if (event.dataTransfer) {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", element.id);
                }
              }}
              onDragOver={(event) => {
                if (!draggingId) return;
                event.preventDefault();
                setOverId(element.id);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (draggingId && draggingId !== element.id)
                  onMove(draggingId, index);
                setDraggingId(null);
                setOverId(null);
              }}
              onDragEnd={() => {
                setDraggingId(null);
                setOverId(null);
              }}
              className={cn(
                "group flex flex-wrap items-center gap-x-1 rounded-md border border-transparent px-1",
                selected && "bg-muted border-foreground/40",
                overId === element.id &&
                  draggingId !== element.id &&
                  "border-blue-600",
                draggingId === element.id && "opacity-50",
              )}
            >
              <button
                type="button"
                data-layer-select
                aria-pressed={selected}
                onClick={() => onSelect(element.id)}
                onKeyDown={(event) => rowKey(event, index)}
                className={cn(
                  "focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-2 rounded-md py-1.5 text-left text-sm focus-visible:ring-2 pointer-coarse:min-h-11",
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
              <div className="flex items-center gap-1 pointer-coarse:w-full pointer-coarse:justify-end">
                <button
                  type="button"
                  aria-label={`Bring ${name} forward`}
                  title="Bring forward (Alt+Up)"
                  disabled={index === elements.length - 1}
                  onClick={() => onMove(element.id, index + 1)}
                  className={cn(iconButton, reveal)}
                >
                  <ChevronUp aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Send ${name} backward`}
                  title="Send backward (Alt+Down)"
                  disabled={index === 0}
                  onClick={() => onMove(element.id, index - 1)}
                  className={cn(iconButton, reveal)}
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
                  className={cn(iconButton, reveal)}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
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
