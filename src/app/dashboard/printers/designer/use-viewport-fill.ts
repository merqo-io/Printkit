import { useLayoutEffect, type RefObject } from "react";

/** Wide and tall enough for an editor that owns the viewport, as Canva's does. */
export const FILL_QUERY = "(min-width: 1024px) and (min-height: 640px)";

/**
 * Publishes the node's distance from the top of the document as
 * `--designer-top`, so its height can be the rest of the viewport, and stops
 * the document scrolling while that fill is on. The dashboard layout above
 * is shared, so the page cannot be made a flex column from the inside.
 */
export function useViewportFill(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(FILL_QUERY);
    const root = document.documentElement;

    const apply = () => {
      if (!query.matches) {
        root.style.removeProperty("overflow");
        node.style.removeProperty("--designer-top");
        return;
      }
      root.style.overflow = "hidden";
      const top = node.getBoundingClientRect().top + window.scrollY;
      node.style.setProperty("--designer-top", `${Math.max(0, top)}px`);
    };

    apply();
    query.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    // The page header above can change height (status wrapping, booth names).
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
    observer?.observe(document.body);
    return () => {
      query.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
      observer?.disconnect();
      root.style.removeProperty("overflow");
    };
  }, [ref]);
}
