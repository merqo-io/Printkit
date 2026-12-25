"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** The label designer shows the label as it will print, so nothing decorates it. */
export function isFestivePlain(path: string): boolean {
  return path.startsWith("/dashboard/printers/designer");
}

/**
 * Leaves its decoration out on a plain page. The path is read on the client
 * because the shared layout does not re-render between dashboard pages, and it
 * is already known during the server render, so nothing shifts on load.
 */
export function FestiveUnlessPlain({ children }: { children: ReactNode }) {
  return isFestivePlain(usePathname()) ? null : children;
}
