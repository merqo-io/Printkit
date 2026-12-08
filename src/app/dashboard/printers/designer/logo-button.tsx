"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Upload } from "lucide-react";
import { Button } from "@merqo/ui/primitives";

export const LOGO_HINT_ID = "designer-logo-hint";

export const LOGO_HINT =
  "PNG or JPEG, up to 512 KB and 1024 by 1024 pixels. The logo prints as a black and white image.";

/** Visible limits under the toolbar while there is no logo; the Logo button points at it. */
export function LogoHint({
  hasBooth,
  hasLogo,
}: {
  hasBooth: boolean;
  hasLogo: boolean;
}) {
  if (!hasBooth || hasLogo) return null;
  return (
    <p id={LOGO_HINT_ID} className="text-muted-foreground text-xs">
      Logo: {LOGO_HINT}
    </p>
  );
}

function triggerLook(inline: boolean, hasLogo: boolean) {
  if (!inline)
    return {
      size: undefined,
      className:
        "h-9 max-sm:w-9 max-sm:px-0 pointer-coarse:h-11 max-sm:pointer-coarse:w-11",
      labelClass: "max-sm:sr-only",
      Icon: Upload,
    };
  return {
    size: "sm" as const,
    className: "pointer-coarse:h-11",
    labelClass: undefined,
    Icon: hasLogo ? Upload : Plus,
  };
}

/**
 * Toolbar entry for the label logo. Without a logo it opens the file picker straight away; with one
 * it opens a small panel for Replace and Remove, so the hint and both actions live in one place.
 * Image files can also be dropped on the button.
 */
export function LogoButton({
  hasLogo,
  uploading,
  canRemove,
  onFile,
  onRemove,
  inline = false,
}: {
  hasLogo: boolean;
  uploading: boolean;
  canRemove: boolean;
  onFile: (file: File) => void;
  onRemove: () => void;
  /** Sits among the Add field buttons: small, text always visible, panel opens leftwards. */
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector("button")?.focus();
    const close = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const look = triggerLook(inline, hasLogo);
  const label = hasLogo ? "Replace logo" : "Upload logo";
  const closeToTrigger = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const pickFile = () => {
    closeToTrigger();
    input.current?.click();
  };

  return (
    <div
      ref={wrapper}
      className="relative"
      onBlur={(event) => {
        // A null relatedTarget (a click that does not focus the button on macOS Safari and Firefox)
        // must not close the panel, or the click on Replace or Remove would be lost.
        const next = event.relatedTarget;
        if (next && !wrapper.current?.contains(next)) setOpen(false);
      }}
      onDragOver={(event) => {
        if (uploading) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null))
          return;
        setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file && !uploading) onFile(file);
      }}
    >
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        data-dragging={dragging}
        size={look.size}
        className={`data-[dragging=true]:bg-muted data-[dragging=true]:border-foreground ${look.className}`}
        title={hasLogo ? "Replace or remove the logo" : LOGO_HINT}
        aria-label={label}
        aria-describedby={hasLogo ? undefined : LOGO_HINT_ID}
        aria-haspopup={hasLogo ? "dialog" : undefined}
        aria-expanded={hasLogo ? open : undefined}
        disabled={uploading}
        onClick={hasLogo ? () => setOpen((value) => !value) : pickFile}
      >
        <look.Icon aria-hidden="true" className="size-4" />
        <span className={look.labelClass}>
          {uploading ? "Uploading…" : "Logo"}
        </span>
      </Button>
      <input
        ref={input}
        aria-hidden="true"
        type="file"
        accept="image/png,image/jpeg"
        disabled={uploading}
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
        className="sr-only"
      />
      {open && hasLogo && (
        <div
          ref={panel}
          role="dialog"
          aria-label="Logo"
          className="bg-card absolute top-full left-0 z-20 mt-2 w-64 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border p-3 shadow-md lg:right-0 lg:left-auto"
        >
          <p className="text-muted-foreground text-xs">{LOGO_HINT}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={pickFile}
            >
              Replace
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canRemove}
              onClick={() => {
                closeToTrigger();
                onRemove();
              }}
            >
              Remove
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
