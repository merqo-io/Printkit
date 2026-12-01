import { useEffect, useRef, useState } from "react";

/**
 * Holds the print-preview blob URL. It is revoked by hand rather than in an
 * effect on `rendered`: a strict-mode effect replay would free the URL while
 * the image is still showing it. The panel scrolls into view when a preview
 * arrives so a long form does not hide it.
 */
export function useRenderedPreview() {
  const [rendered, setRendered] = useState<string | null>(null);
  const renderedUrl = useRef<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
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
  useEffect(() => {
    if (rendered) panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [rendered]);
  return { rendered, showRendered, panel };
}
