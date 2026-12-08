import type { ComponentProps } from "react";
import { FormError } from "@merqo/ui";
import type { StickerTemplate } from "@/lib/sticker-template";
import { alignOnSticker } from "./element-edit";
import { AddFieldCard } from "./add-field-card";
import { LayersCard } from "./layers-card";
import { PhoneEditorBar } from "./phone-editor-bar";
import { PositionPanel } from "./position-panel";
import { clampEdit } from "./sticker-move";
import { StickerSize } from "./sticker-size";
import type { DesignerPrinter } from "./designer-printer";

type Element = StickerTemplate["elements"][number];
type BarProps = ComponentProps<typeof PhoneEditorBar>;

/**
 * The phone editor's bottom bar plus the panels its sheets show. The panels
 * are the desktop side column's own components, wired to the designer's own
 * handlers, so nothing about editing differs between the two layouts.
 */
export function PhoneEditor({
  template,
  selected,
  selectedId,
  printer,
  logo,
  error,
  previewOpen,
  bar,
  onSelect,
  onAdd,
  onResize,
  onMatch,
  onChange,
  onRemove,
  onToggle,
  onMove,
  onLogoFile,
  onLogoRemove,
}: {
  template: StickerTemplate;
  selected: Element | undefined;
  selectedId: string;
  printer?: DesignerPrinter;
  /** Absent for an unsaved booth, where an upload has nowhere to go. */
  logo?: { hasLogo: boolean; uploading: boolean };
  error: string;
  /** The preview dialog shows the error itself while it is open. */
  previewOpen: boolean;
  bar: Pick<
    BarProps,
    | "rendering"
    | "printing"
    | "saving"
    | "printDisabled"
    | "printBlocker"
    | "moreSignal"
    | "onRender"
    | "onPrint"
    | "onDone"
  >;
  onSelect: (id: string) => void;
  onAdd: (element: Element) => void;
  onResize: (value: StickerTemplate) => void;
  onMatch?: () => void;
  onChange: (
    element: Element,
    values: Partial<Element>,
    more?: boolean,
  ) => void;
  onRemove: (element: Element) => void;
  onToggle: (id: string, key: "hidden" | "locked") => void;
  onMove: (id: string, toIndex: number) => void;
  onLogoFile: (file: File) => void;
  onLogoRemove: () => void;
}) {
  const canRemove = template.elements.length > 1;
  return (
    <>
      <FormError message={previewOpen ? "" : error} />
      <PhoneEditorBar
        {...bar}
        selected={selected}
        canRemove={canRemove}
        canSave={Boolean(logo)}
        onChange={(values) => selected && onChange(selected, values)}
        onRemove={() => selected && onRemove(selected)}
        onLogoFile={onLogoFile}
        sheets={{
          add: (
            <AddFieldCard
              template={template}
              onAdd={onAdd}
              logo={
                logo && {
                  ...logo,
                  onFile: onLogoFile,
                  onRemove: onLogoRemove,
                }
              }
            />
          ),
          layers: (
            <LayersCard
              elements={template.elements}
              selectedId={selectedId}
              onSelect={onSelect}
              onToggle={onToggle}
              onMove={onMove}
              onRemove={onRemove}
            />
          ),
          size: (
            <StickerSize
              template={template}
              onChange={onResize}
              printer={printer}
              onMatch={onMatch}
            />
          ),
          position: selected && (
            <PositionPanel
              selected={selected}
              canRemove={canRemove}
              accepts={(key, value) =>
                // Finished when clamping would not change what was typed.
                clampEdit(template, selected, { [key]: value })[key] === value
              }
              onChange={(values, continuing) =>
                onChange(selected, values, continuing)
              }
              onRemove={() => onRemove(selected)}
              onAlign={(alignment) =>
                onChange(
                  selected,
                  alignOnSticker(template, selected, alignment),
                )
              }
            />
          ),
        }}
      />
    </>
  );
}
