import type { StickerTemplate } from "@/lib/sticker-template";
import { AddFieldButtons } from "./add-field-buttons";
import { LogoButton } from "./logo-button";

type Element = StickerTemplate["elements"][number];

/** The logo button only shows for a saved booth, where an upload has somewhere to go. */
export function AddFieldCard({
  template,
  onAdd,
  logo,
}: {
  template: StickerTemplate;
  onAdd: (element: Element) => void;
  logo?: {
    hasLogo: boolean;
    uploading: boolean;
    onFile: (file: File) => void;
    onRemove: () => void;
  };
}) {
  return (
    <div className="bg-card rounded-xl border p-4 shadow-sm">
      <h2 className="text-sm font-semibold">Add field</h2>
      <div className="mt-3 flex flex-wrap items-start gap-2">
        <AddFieldButtons template={template} onAdd={onAdd} />
        {logo && (
          <LogoButton
            inline
            hasLogo={logo.hasLogo}
            uploading={logo.uploading}
            canRemove={template.elements.length > 1}
            onFile={logo.onFile}
            onRemove={logo.onRemove}
          />
        )}
      </div>
    </div>
  );
}
