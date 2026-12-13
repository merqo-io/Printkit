"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { InfoTooltip } from "@merqo/ui";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import {
  addableFields,
  isTextFull,
  newFieldElement,
  textFullReason,
} from "./add-field-elements";
import { deleteBlockedReason } from "./element-name";
import { LOGO_HINT } from "./logo-button";
import { names } from "./sticker-content";
import { LayersPanel } from "./layers-panel";

export const LAYERS_OPEN_KEY = "printkit.designer.layersOpen";

type Element = StickerTemplate["elements"][number];

// Storage can throw (private mode, blocked cookies); the card then simply stays open.
function readOpen() {
  try {
    return window.localStorage.getItem(LAYERS_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeOpen(open: boolean) {
  try {
    window.localStorage.setItem(LAYERS_OPEN_KEY, open ? "1" : "0");
  } catch {
    // Not persisted; the choice still applies for this visit.
  }
}

const ITEM = "pointer-coarse:min-h-11";

/**
 * The side panel's Layers card: a collapsible list with the Add menu in its header, so adding a
 * field never needs the list open. The logo entries only exist for a saved booth, where an upload
 * has somewhere to go.
 */
export function LayersCard({
  template,
  onAdd,
  onAddText,
  logo,
  ...panel
}: ComponentProps<typeof LayersPanel> & {
  template: StickerTemplate;
  onAdd: (element: Element) => void;
  onAddText: () => void;
  logo?: {
    hasLogo: boolean;
    uploading: boolean;
    onFile: (file: File) => void;
    onRemove: () => void;
  };
}) {
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  const hintId = useId();
  const input = useRef<HTMLInputElement>(null);
  // The menu returns focus to its trigger on close, which would end the new box's edit at once.
  const addedText = useRef(false);

  // Storage is only readable after mount, so the saved choice is applied here rather than in the
  // initial state, which would differ between server and client render.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage is unavailable during server render
    setOpen(readOpen());
  }, []);

  const textFull = isTextFull(template);
  const logoElement = template.elements.find((e) => e.kind === "logo");
  const logoRemoveReason = logoElement
    ? deleteBlockedReason(logoElement, template.elements.length)
    : "";
  let logoLabel = "Logo";
  if (logo?.uploading) logoLabel = "Uploading…";
  else if (logo?.hasLogo) logoLabel = "Replace logo";

  return (
    <div className="bg-card rounded-xl border p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <h2 className="min-w-0 text-sm font-semibold">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => {
                writeOpen(!open);
                setOpen(!open);
              }}
              className="focus-visible:ring-ring flex items-center gap-1 rounded-md focus-visible:ring-2 pointer-coarse:min-h-10"
            >
              {open ? (
                <ChevronDown aria-hidden="true" className="size-4" />
              ) : (
                <ChevronRight aria-hidden="true" className="size-4" />
              )}
              Layers ({panel.elements.length})
            </button>
          </h2>
          <InfoTooltip
            ariaLabel="About layers"
            triggerClassName="size-6 pointer-coarse:size-11 shrink-0"
            iconClassName="size-4"
            content="Select a layer, then drag it on the sticker or use the arrow keys. The top layer is in front."
          />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Add field"
              className="pointer-coarse:h-10"
            >
              <Plus aria-hidden="true" className="size-4" />
              Add
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="min-w-48"
            onCloseAutoFocus={(event) => {
              if (!addedText.current) return;
              addedText.current = false;
              event.preventDefault();
            }}
          >
            {addableFields(template).map((field) => (
              <DropdownMenuItem
                key={field}
                className={ITEM}
                onSelect={() => onAdd(newFieldElement(template, field))}
              >
                {names[field]}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              className={ITEM}
              disabled={textFull}
              onSelect={() => {
                addedText.current = true;
                onAddText();
              }}
            >
              Text
              {textFull && (
                <span className="text-muted-foreground ml-1 max-w-60 text-xs whitespace-normal">
                  ({textFullReason})
                </span>
              )}
            </DropdownMenuItem>
            {logo && (
              <>
                <DropdownMenuItem
                  className={ITEM}
                  disabled={logo.uploading}
                  aria-describedby={hintId}
                  onSelect={() => input.current?.click()}
                >
                  {logoLabel}
                </DropdownMenuItem>
                <span
                  id={hintId}
                  className="text-muted-foreground block max-w-60 px-2 pb-1.5 text-xs whitespace-normal"
                >
                  {LOGO_HINT}
                </span>
              </>
            )}
            {logo?.hasLogo && (
              <DropdownMenuItem
                className={ITEM}
                disabled={Boolean(logoRemoveReason)}
                onSelect={logo.onRemove}
              >
                Remove logo
                {logoRemoveReason && (
                  <span className="text-muted-foreground ml-1 text-xs">
                    ({logoRemoveReason})
                  </span>
                )}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {logo && (
        <input
          ref={input}
          aria-hidden="true"
          type="file"
          accept="image/png,image/jpeg"
          disabled={logo.uploading}
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) logo.onFile(file);
          }}
          className="sr-only"
        />
      )}
      <div id={bodyId} hidden={!open}>
        <LayersPanel {...panel} />
      </div>
    </div>
  );
}
