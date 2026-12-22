"use client";

import Image from "next/image";
import type { StickerTemplate } from "@/lib/sticker-template";
import { removeStickerLogo, uploadStickerLogo } from "./actions";
import { examples } from "./sticker-content";
import { findFreeSpot } from "./sticker-move";

type Element = StickerTemplate["elements"][number];
type LogoElement = Extract<Element, { kind: "logo" }>;

export async function uploadLogo(
  locationId: string,
  file: File,
): Promise<
  { ok: true; path: string; url: string } | { ok: false; error: string }
> {
  const body = new FormData();
  body.set("locationId", locationId);
  body.set("file", file);
  return uploadStickerLogo(body).catch(() => ({
    ok: false as const,
    error: "Could not upload the logo. Please try again.",
  }));
}

// The server keeps files that saved versions still use, so the preview URL is only dropped once the
// file is really gone; Undo can still show a kept logo.
export function discardLogo(
  locationId: string,
  path: string,
  onGone: (path: string) => void,
) {
  void removeStickerLogo(locationId, path)
    .then((result) => {
      if (result.ok && !result.kept) onGone(path);
    })
    .catch(() => undefined);
}

export function newLogoElement(
  template: StickerTemplate,
  path: string,
): LogoElement {
  const size = Math.min(
    12,
    template.widthMm - 2 * template.marginMm,
    template.heightMm - 2 * template.marginMm,
  );
  return {
    id: crypto.randomUUID(),
    kind: "logo",
    path,
    ...findFreeSpot(template, size, size),
    widthMm: size,
    heightMm: size,
  };
}

export function ElementFace({
  element,
  logoUrls,
  asPrinted = false,
}: {
  element: Element;
  logoUrls: Record<string, string>;
  /** Approximates the printer's black-and-white dither of the logo. */
  asPrinted?: boolean;
}) {
  if (element.kind === "field") return <>{examples[element.field]}</>;
  if (element.kind === "text") return <>{element.text}</>;
  const url = logoUrls[element.path];
  if (!url) return <>Logo</>;
  return (
    <Image
      unoptimized
      fill
      src={url}
      alt="Logo"
      className="pointer-events-none object-contain"
      style={asPrinted ? { filter: "grayscale(1) contrast(3)" } : undefined}
    />
  );
}
