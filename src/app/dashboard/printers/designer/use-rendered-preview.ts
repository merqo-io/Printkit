import { useEffect, useRef, useState } from "react";
import type { StickerTemplate } from "@/lib/sticker-template";

export function postPreview(
  template: StickerTemplate,
  locationId?: string,
): Promise<Response> {
  // The route draws logos only for a location the vendor owns.
  const query = locationId ? `?location=${encodeURIComponent(locationId)}` : "";
  return fetch(`/api/sticker-preview${query}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(template),
    // A stalled request must not leave the button spinning forever.
    signal: AbortSignal.timeout(20_000),
  });
}

export async function previewFailure(response: Response): Promise<string> {
  const data: unknown = await response.json();
  const overflow =
    typeof data === "object" &&
    data !== null &&
    "error" in data &&
    data.error === "text_overflow";
  return overflow
    ? "Some text does not fit. Enlarge its field or reduce the text size."
    : "Could not render the preview. Check the design and try again.";
}

/**
 * Holds the print-preview blob URL. It is revoked by hand rather than in an
 * effect on `rendered`: a strict-mode effect replay would free the URL while
 * the image is still showing it.
 */
export function useRenderedPreview() {
  const [rendered, setRendered] = useState<string | null>(null);
  const renderedUrl = useRef<string | null>(null);
  const showRendered = (url: string | null) => {
    if (renderedUrl.current) URL.revokeObjectURL(renderedUrl.current);
    renderedUrl.current = url;
    setRendered(url);
  };
  useEffect(
    () => () => {
      if (renderedUrl.current) URL.revokeObjectURL(renderedUrl.current);
    },
    [],
  );
  return { rendered, showRendered };
}
