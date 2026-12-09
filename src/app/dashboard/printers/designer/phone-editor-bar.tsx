import { useRef, useState, type ComponentType, type ReactNode } from "react";
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Eye,
  ImageUp,
  Layers,
  Move,
  Plus,
  Printer,
  Ruler,
  Trash2,
  Type,
} from "lucide-react";
import { Button } from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import { stepFontSize } from "./element-edit";
import { deleteBlockedReason, elementName } from "./element-name";
import { PhoneSheet } from "./phone-sheet";

type Element = StickerTemplate["elements"][number];
type TextElement = Exclude<Element, { kind: "logo" }>;
type Align = "left" | "center" | "right";
type Change = (values: Partial<Element>) => void;

const NEXT_ALIGN: Record<Align, Align> = {
  left: "center",
  center: "right",
  right: "left",
};
const ALIGN_ICON = {
  left: AlignLeft,
  center: AlignCenter,
  right: AlignRight,
} as const;
const ALIGN_LABEL = { left: "Left", center: "Center", right: "Right" } as const;

type SheetId = "add" | "layers" | "size" | "textSize" | "position" | "align";

const SHEET_TITLE: Record<SheetId, string> = {
  add: "Add",
  layers: "Layers",
  size: "Label size",
  textSize: "Text size",
  position: "Position",
  align: "Align on sticker",
};

type Sheets = Record<"add" | "layers" | "size" | "position", ReactNode>;

function BarButton({
  label,
  icon: Icon,
  pressed,
  blocked,
  onClick,
}: {
  label: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  pressed?: boolean;
  /** aria-disabled instead of disabled, so a tap can still explain why. */
  blocked?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-disabled={blocked ? true : undefined}
      onClick={onClick}
      className="focus-visible:ring-ring hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background flex min-h-14 min-w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md px-2 text-[11px] leading-tight font-medium focus-visible:ring-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
    >
      <Icon aria-hidden={true} className="size-5" />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

function printReason(printing: boolean, saving: boolean, blocker: string) {
  if (printing) return "A test label is being sent.";
  if (saving) return "The design is being saved.";
  return blocker || "Printing is not available right now.";
}

function IdleItems({
  canSave,
  rendering,
  printing,
  printBlocked,
  reason,
  openSheet,
  onRender,
  onPrint,
  onBlocked,
}: {
  canSave: boolean;
  rendering: boolean;
  printing: boolean;
  printBlocked: boolean;
  reason: string;
  openSheet: (id: SheetId) => void;
  onRender: () => void;
  onPrint: () => void;
  onBlocked: (text: string) => void;
}) {
  return (
    <>
      <BarButton label="Add" icon={Plus} onClick={() => openSheet("add")} />
      <BarButton
        label="Layers"
        icon={Layers}
        onClick={() => openSheet("layers")}
      />
      <BarButton
        label="Label size"
        icon={Ruler}
        onClick={() => openSheet("size")}
      />
      <BarButton
        label={rendering ? "Rendering…" : "Preview"}
        icon={Eye}
        blocked={rendering}
        onClick={() => {
          if (rendering) return;
          onRender();
        }}
      />
      {canSave && (
        <BarButton
          label={printing ? "Sending…" : "Print test"}
          icon={Printer}
          blocked={printBlocked}
          onClick={() => (printBlocked ? onBlocked(reason) : onPrint())}
        />
      )}
    </>
  );
}

function TextItems({
  text,
  onChange,
  openSheet,
}: {
  text: TextElement;
  onChange: Change;
  openSheet: (id: SheetId) => void;
}) {
  return (
    <>
      <BarButton
        label="Text size"
        icon={Type}
        onClick={() => openSheet("textSize")}
      />
      <BarButton
        label="Bold"
        icon={Bold}
        pressed={text.bold}
        onClick={() => onChange({ bold: !text.bold })}
      />
      <BarButton
        label={`Align ${ALIGN_LABEL[text.align]}`}
        icon={ALIGN_ICON[text.align]}
        onClick={() => onChange({ align: NEXT_ALIGN[text.align] })}
      />
    </>
  );
}

function SelectedItems({
  selected,
  canRemove,
  canSave,
  onChange,
  onRemove,
  onDone,
  openSheet,
  onBlocked,
  onReplaceLogo,
}: {
  selected: Element;
  canRemove: boolean;
  canSave: boolean;
  onChange: Change;
  onRemove: () => void;
  onDone: () => void;
  openSheet: (id: SheetId) => void;
  onBlocked: (text: string) => void;
  onReplaceLogo: () => void;
}) {
  const locked = Boolean(selected.locked);
  const deleteBlocked = deleteBlockedReason(selected, canRemove ? 2 : 1);
  return (
    <>
      {selected.kind !== "logo" && !locked && (
        <TextItems text={selected} onChange={onChange} openSheet={openSheet} />
      )}
      {selected.kind === "logo" && !locked && canSave && (
        <BarButton label="Replace" icon={ImageUp} onClick={onReplaceLogo} />
      )}
      <BarButton
        label="Position"
        icon={Move}
        onClick={() => openSheet("position")}
      />
      {!locked && (
        <BarButton
          label="Align on sticker"
          icon={AlignHorizontalJustifyCenter}
          onClick={() => openSheet("align")}
        />
      )}
      <BarButton
        label="Delete"
        icon={Trash2}
        blocked={Boolean(deleteBlocked)}
        onClick={() => (deleteBlocked ? onBlocked(deleteBlocked) : onRemove())}
      />
      <BarButton label="Done" icon={Check} onClick={onDone} />
    </>
  );
}

function TextSizeSheet({
  text,
  onChange,
}: {
  text: TextElement;
  onChange: Change;
}) {
  const locked = Boolean(text.locked);
  const step = (direction: 1 | -1) =>
    onChange({ fontSizeMm: stepFontSize(text.fontSizeMm, direction) });
  return (
    <div className="flex items-center justify-center gap-4">
      <Button
        type="button"
        variant="outline"
        className="h-12 min-w-24"
        disabled={locked}
        onClick={() => step(-1)}
      >
        Smaller
      </Button>
      <output
        aria-label="Font size in millimetres"
        className="min-w-12 text-center text-lg tabular-nums"
      >
        {text.fontSizeMm.toFixed(1)}
      </output>
      <Button
        type="button"
        variant="outline"
        className="h-12 min-w-24"
        disabled={locked}
        onClick={() => step(1)}
      >
        Larger
      </Button>
    </div>
  );
}

function sheetTitle(sheet: SheetId | null, selected: Element | undefined) {
  if (!sheet) return "";
  const forField = sheet === "position" || sheet === "align";
  return forField && selected
    ? `${SHEET_TITLE[sheet]}: ${elementName(selected)}`
    : SHEET_TITLE[sheet];
}

function SheetBody({
  sheet,
  sheets,
  selected,
  onChange,
}: {
  sheet: SheetId | null;
  sheets: Sheets;
  selected: Element | undefined;
  onChange: Change;
}) {
  switch (sheet) {
    case "add":
    case "layers":
    case "size":
      return sheets[sheet];
    case "position":
    case "align":
      return sheets.position;
    case "textSize":
      return selected && selected.kind !== "logo" ? (
        <TextSizeSheet text={selected} onChange={onChange} />
      ) : null;
    default:
      return null;
  }
}

/**
 * Canva-style bottom bar for phones. What it offers follows the selection;
 * the bottom sheets render the same panels the desktop side column uses, so
 * every edit still goes through the designer's single update path.
 */
export function PhoneEditorBar({
  selected,
  canRemove,
  canSave,
  sheets,
  rendering,
  printing,
  saving,
  printDisabled,
  printBlocker,
  moreSignal,
  onChange,
  onRemove,
  onDone,
  onRender,
  onPrint,
  onLogoFile,
}: {
  selected: Element | undefined;
  canRemove: boolean;
  /** True for a saved booth: Print test and logo upload need somewhere to go. */
  canSave: boolean;
  sheets: Sheets;
  rendering: boolean;
  printing: boolean;
  saving: boolean;
  printDisabled: boolean;
  printBlocker: string;
  /** Increments whenever the chip's More button is tapped. */
  moreSignal: number;
  onChange: Change;
  onRemove: () => void;
  onDone: () => void;
  onRender: () => void;
  onPrint: () => void;
  onLogoFile: (file: File) => void;
}) {
  const [sheet, setSheet] = useState<SheetId | null>(null);
  // The last open sheet is kept so its title and body stay put while the close animation runs.
  const [shown, setShown] = useState<SheetId | null>(null);
  const [shownTitle, setShownTitle] = useState("");
  const nav = useRef<HTMLElement>(null);
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const selectedId = selected?.id;
  const [seenId, setSeenId] = useState(selectedId);
  const [seenMore, setSeenMore] = useState(moreSignal);

  // Sheets belong to one selection, so a changed selection closes them; the
  // chip's More button is the only way back into the new field's sheet.
  if (seenId !== selectedId) {
    setSeenId(selectedId);
    setSheet(null);
    setNotice("");
  }
  if (seenMore !== moreSignal) {
    setSeenMore(moreSignal);
    setSheet(selected && selected.kind !== "logo" ? "textSize" : "position");
  }
  const title = sheetTitle(sheet, selected);
  if (sheet && (sheet !== shown || title !== shownTitle)) {
    setShown(sheet);
    setShownTitle(title);
  }

  const openSheet = (id: SheetId) => {
    setNotice("");
    setSheet(id);
  };

  return (
    <>
      <nav
        ref={nav}
        tabIndex={-1}
        aria-label="Editor tools"
        data-phone-bar
        className="bg-card fixed outline-none inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_8px_rgb(0_0_0/0.08)]"
      >
        <p
          role="status"
          className="text-muted-foreground px-3 pt-1 text-xs empty:hidden"
        >
          {notice}
        </p>
        <div className="flex gap-1 overflow-x-auto overscroll-x-contain px-2 py-1 [scrollbar-width:none]">
          {selected ? (
            <SelectedItems
              selected={selected}
              canRemove={canRemove}
              canSave={canSave}
              onChange={onChange}
              onRemove={onRemove}
              onDone={onDone}
              openSheet={openSheet}
              onBlocked={setNotice}
              onReplaceLogo={() => input.current?.click()}
            />
          ) : (
            <IdleItems
              canSave={canSave}
              rendering={rendering}
              printing={printing}
              printBlocked={printing || saving || printDisabled}
              reason={printReason(printing, saving, printBlocker)}
              openSheet={openSheet}
              onRender={onRender}
              onPrint={onPrint}
              onBlocked={setNotice}
            />
          )}
        </div>
      </nav>
      {canSave && (
        <input
          ref={input}
          aria-hidden="true"
          type="file"
          accept="image/png,image/jpeg"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) onLogoFile(file);
          }}
        />
      )}
      <PhoneSheet
        title={shownTitle}
        fallbackFocus={() => nav.current}
        open={sheet !== null}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
      >
        <SheetBody
          sheet={shown}
          sheets={sheets}
          selected={selected}
          onChange={onChange}
        />
      </PhoneSheet>
    </>
  );
}
