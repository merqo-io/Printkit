import { unstable_rethrow } from "next/navigation";

/** A page's catch for a failed load, letting `notFound` and redirects through. */
export function loadFailed(error: unknown): null {
  unstable_rethrow(error);
  console.error("admin load failed", error);
  return null;
}
