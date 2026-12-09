import { createContext, useState, useSyncExternalStore } from "react";

/** Phones only, aligned with Tailwind's `sm`; touch laptops and tablets keep the desktop side column. */
export const PHONE_QUERY = "(max-width: 639px)";

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const snapshot = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia(PHONE_QUERY).matches;

/**
 * Decided in JS rather than with `hidden sm:block` so the phone and desktop
 * trees are never both mounted: the size fields and layer list carry fixed
 * ids and would otherwise be duplicated in the DOM.
 */
export function usePhone() {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

/** Set by the designer on phones; the floating element toolbar then renders as a small chip. */
export const PhoneChipContext = createContext<{
  onMore: () => void;
} | null>(null);

/** Keeps phone-only conditionals out of the designer's own branching. */
export const byPhone = <T>(phone: boolean, onPhone: T, otherwise: T) =>
  phone ? onPhone : otherwise;

/**
 * Phone flag, the chip context value, and a counter the bottom bar watches
 * so the chip's More button can open the selected field's sheet.
 */
export function usePhoneEditor() {
  const phone = usePhone();
  const [moreSignal, setMoreSignal] = useState(0);
  const chip = phone ? { onMore: () => setMoreSignal((n) => n + 1) } : null;
  return { phone, moreSignal, chip };
}

/** Taps on the bare canvas (not a field) clear the selection on phones, like Canva. */
export const deselectOnBareTap = (phone: boolean, deselect: () => void) =>
  phone
    ? (event: { target: unknown; currentTarget: unknown }) => {
        if (event.target === event.currentTarget) deselect();
      }
    : undefined;
