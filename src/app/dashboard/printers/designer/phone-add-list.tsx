"use client";

import { useRef } from "react";
import { Button } from "@merqo/ui/primitives";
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

type Element = StickerTemplate["elements"][number];

/**
 * The Add sheet's entries: the same elements the Layers card's Add menu offers, as full-width
 * buttons because a menu inside a sheet would stack two overlays on a phone. Reasons are plain text
 * since phones never show title tooltips.
 */
export function PhoneAddList({
  template,
  onAdd,
  onAddText,
  logo,
}: {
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
  const input = useRef<HTMLInputElement>(null);
  const textFull = isTextFull(template);
  const logoElement = template.elements.find((e) => e.kind === "logo");
  const removeReason = logoElement
    ? deleteBlockedReason(logoElement, template.elements.length)
    : "";
  let logoLabel = "Add logo";
  if (logo?.uploading) logoLabel = "Uploading…";
  else if (logo?.hasLogo) logoLabel = "Replace logo";

  return (
    <div className="flex flex-col gap-2">
      {addableFields(template).map((field) => (
        <Button
          key={field}
          type="button"
          variant="outline"
          className="h-11 justify-start"
          onClick={() => onAdd(newFieldElement(template, field))}
        >
          Add {names[field]}
        </Button>
      ))}
      <Button
        type="button"
        variant="outline"
        className="h-11 justify-start"
        aria-disabled={textFull || undefined}
        onClick={() => !textFull && onAddText()}
      >
        Add text
      </Button>
      {textFull && (
        <p role="status" className="text-muted-foreground text-xs">
          {textFullReason}
        </p>
      )}
      {logo && (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-11 justify-start"
            disabled={logo.uploading}
            onClick={() => input.current?.click()}
          >
            {logoLabel}
          </Button>
          <p className="text-muted-foreground text-xs">{LOGO_HINT}</p>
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
        </>
      )}
      {logo?.hasLogo && (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-11 justify-start"
            aria-disabled={Boolean(removeReason) || undefined}
            onClick={() => !removeReason && logo.onRemove()}
          >
            Remove logo
          </Button>
          {removeReason && (
            <p role="status" className="text-muted-foreground text-xs">
              {removeReason}
            </p>
          )}
        </>
      )}
    </div>
  );
}
