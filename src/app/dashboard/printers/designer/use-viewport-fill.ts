import { useLayoutEffect, type RefObject } from "react";
import { PHONE_QUERY } from "./use-phone";

/** Wide screens with a precise pointer; tablets keep a scrolling page so on-screen keyboards can reveal inputs. */
export const FILL_QUERY = "(min-width: 1024px) and (not (pointer: coarse))";
/** Smallest shell height (28rem) the editor stays usable at. */
export const MIN_SHELL_PX = 448;
/** Breathing room kept under the shell, matching the 1rem in its height. */
const BOTTOM_GAP_PX = 16;

/** Marks the preview area whose top edge the phone layout sizes itself from. */
export const CANVAS_AREA_ATTR = "data-canvas-area";

/**
 * Publishes the node's distance from the top of the document as
 * `--designer-top`, so its height can be the rest of the viewport. The
 * document is locked against scrolling only while the shell at its minimum
 * height fits under the chrome; otherwise the page scrolls so nothing is
 * clipped (short windows, browser zoom). The dashboard layout above is shared,
 * so the page cannot be a flex column from the inside.
 *
 * On phones nothing is locked; `--designer-top` is instead the preview area's
 * own top edge, so the canvas can fill what is left above the fixed bottom bar.
 */
export function useViewportFill(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(FILL_QUERY);
    const root = document.documentElement;
    let locked = false;
    let previousOverflow = "";

    const unlock = () => {
      if (!locked) return;
      root.style.overflow = previousOverflow;
      locked = false;
    };

    const phoneQuery = window.matchMedia(PHONE_QUERY);

    const apply = () => {
      if (phoneQuery.matches) {
        unlock();
        const area = node.querySelector(`[${CANVAS_AREA_ATTR}]`) ?? node;
        const areaTop = area.getBoundingClientRect().top + window.scrollY;
        node.style.setProperty("--designer-top", `${Math.max(0, areaTop)}px`);
        return;
      }
      if (!query.matches) {
        unlock();
        node.style.removeProperty("--designer-top");
        return;
      }
      const top = node.getBoundingClientRect().top + window.scrollY;
      node.style.setProperty("--designer-top", `${Math.max(0, top)}px`);
      if (top + MIN_SHELL_PX + BOTTOM_GAP_PX > window.innerHeight) {
        unlock();
        return;
      }
      if (!locked) {
        // A leftover scroll offset would hide the top of the page once locked.
        window.scrollTo(0, 0);
        previousOverflow = root.style.overflow;
        root.style.overflow = "hidden";
        locked = true;
      }
    };

    apply();
    query.addEventListener("change", apply);
    phoneQuery.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    // The page header above can change height (status wrapping, booth names);
    // body never shrinks, so the shell's neighbours are watched instead.
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
    for (const watched of [
      node,
      node.parentElement,
      node.previousElementSibling,
    ]) {
      if (watched) observer?.observe(watched);
    }
    return () => {
      query.removeEventListener("change", apply);
      phoneQuery.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
      observer?.disconnect();
      unlock();
    };
  }, [ref]);
}
