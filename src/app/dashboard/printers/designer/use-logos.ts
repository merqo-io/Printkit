import { useEffect, useRef, useState } from "react";
import type { StickerTemplate } from "@/lib/sticker-template";
import { discardLogo, newLogoElement, uploadLogo } from "./logo-panel";

const logoPaths = (template: StickerTemplate) =>
  template.elements.flatMap((element) =>
    element.kind === "logo" ? [element.path] : [],
  );

/**
 * Deletes a stored logo only once nothing can bring it back: not the design on
 * screen, not an Undo step and not the saved design. Leaving the designer drops
 * the Undo steps. A closed tab runs nothing, which leaves the file to
 * scripts/cleanup-sticker-logos.mjs.
 */
function useLogoFiles({
  locationId,
  template,
  history,
  savedTemplate,
  saving,
  onGone,
}: {
  locationId?: string;
  template: StickerTemplate;
  history: StickerTemplate[];
  savedTemplate: StickerTemplate;
  saving: boolean;
  onGone: (path: string) => void;
}) {
  const known = useRef(new Set<string>());
  const atExit = useRef({ saved: new Set<string>(), saving: false });
  const mounted = useRef(true);

  const discard = (path: string) => {
    if (locationId) discardLogo(locationId, path, onGone);
  };

  useEffect(() => {
    atExit.current = { saved: new Set(logoPaths(savedTemplate)), saving };
    const inUse = new Set(
      [template, savedTemplate, ...history].flatMap(logoPaths),
    );
    for (const path of inUse) known.current.add(path);
    // A save in flight may still refer to a file that just left the history.
    if (saving) return;
    for (const path of known.current) {
      if (inUse.has(path)) continue;
      known.current.delete(path);
      discard(path);
    }
  });

  useEffect(() => {
    mounted.current = true;
    const paths = known.current;
    return () => {
      mounted.current = false;
      const { saved, saving: inFlight } = atExit.current;
      if (!locationId || inFlight) return;
      for (const path of paths)
        if (!saved.has(path)) discardLogo(locationId, path, () => {});
    };
  }, [locationId]);

  return { discard, isMounted: () => mounted.current };
}

type Element = StickerTemplate["elements"][number];

/** The designer's logo uploads: their preview URLs, progress and stored files. */
export function useLogos({
  initialLogoUrls,
  onReplace,
  onAdd,
  ...design
}: Omit<Parameters<typeof useLogoFiles>[0], "onGone"> & {
  initialLogoUrls: Record<string, string>;
  onReplace: (id: string, path: string) => void;
  onAdd: (element: Element) => void;
}) {
  const { locationId, template } = design;
  const [logoUrls, setLogoUrls] = useState(initialLogoUrls);
  const [uploading, setUploading] = useState(false);
  const [logoError, setLogoError] = useState("");
  const files = useLogoFiles({
    ...design,
    onGone: (path) =>
      setLogoUrls((urls) =>
        Object.fromEntries(
          Object.entries(urls).filter(([key]) => key !== path),
        ),
      ),
  });

  // `replacingId` names the logo element that existed when the upload began.
  function place(path: string, replacingId?: string) {
    // The vendor's removal of a logo wins over the upload meant to replace it.
    if (
      replacingId &&
      !template.elements.some((element) => element.id === replacingId)
    )
      return files.discard(path);
    // Undo can put a logo back during an upload, and a sticker keeps only one.
    const current = template.elements.find(
      (element) => element.kind === "logo",
    );
    if (current) return onReplace(current.id, path);
    onAdd(newLogoElement(template, path));
  }
  // An upload finishes renders later, so it must apply to the design as it is then.
  const placeRef = useRef(place);
  useEffect(() => {
    placeRef.current = place;
  });

  async function chooseLogo(file: File) {
    if (!locationId) return;
    // Dropped files skip the picker's accept filter, so the type is checked here too.
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setLogoError("The logo must be a PNG or JPEG.");
      return;
    }
    const replacingId = template.elements.find(
      (element) => element.kind === "logo",
    )?.id;
    setUploading(true);
    setLogoError("");
    const result = await uploadLogo(locationId, file);
    setUploading(false);
    if (!result.ok) {
      setLogoError(result.error);
      return;
    }
    if (!files.isMounted()) return files.discard(result.path);
    setLogoUrls((urls) => ({ ...urls, [result.path]: result.url }));
    placeRef.current(result.path, replacingId);
  }

  return { logoUrls, uploading, logoError, chooseLogo };
}
