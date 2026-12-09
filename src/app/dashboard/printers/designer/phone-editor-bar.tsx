import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Bold,
  Check,
  Eye,
  ImageUp,
  Italic,
  Layers,
  Move,
  Palette,
  Plus,
  Printer,
  Ruler,
  Type,
} from "lucide-react";
import type { StickerTemplate } from "@/lib/sticker-template";
import { elementName } from "./element-name";
import { PhoneSheet } from "./phone-sheet";
import type { SheetRequest } from "./use-phone";

type Element = StickerTemplate["elements"][number];
type TextElement = Exclude<Element, { kind: "logo" }>;
type Change = (values: Partial<Element>) => void;

type SheetId =
  "add" | "layers" | "size" | "textStyle" | "textColor" | "position";

const SHEET_TITLE: Record<SheetId, string> = {
  add: "Add",
  layers: "Layers",
  size: "Label size",
  textStyle: "Text style",
  textColor: "Text colour",
  position: "Position",
};

const FIELD_SHEETS: readonly SheetId[] = ["textStyle", "textColor", "position"];

type Sheets = Record<SheetId, ReactNode>;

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
      className="focus-visible:ring-ring hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-background flex min-h-14 min-w-11 flex-col items-center justify-center gap-1 rounded-md px-0.5 text-[11px] leading-tight font-medium focus-visible:ring-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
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
    <div className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-1">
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
    </div>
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
        label="Bold"
        icon={Bold}
        pressed={text.bold}
        onClick={() => onChange({ bold: !text.bold })}
      />
      <BarButton
        label="Italic"
        icon={Italic}
        pressed={text.italic === true}
        onClick={() => onChange({ italic: text.italic !== true })}
      />
      <BarButton
        label="Colour"
        icon={Palette}
        onClick={() => openSheet("textColor")}
      />
      <BarButton
        label="Text"
        icon={Type}
        onClick={() => openSheet("textStyle")}
      />
    </>
  );
}

function SelectedItems({
  selected,
  canSave,
  onChange,
  onDone,
  openSheet,
  onReplaceLogo,
}: {
  selected: Element;
  canSave: boolean;
  onChange: Change;
  onDone: () => void;
  openSheet: (id: SheetId) => void;
  onReplaceLogo: () => void;
}) {
  const locked = Boolean(selected.locked);
  return (
    <>
      <div className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-1">
        {selected.kind !== "logo" && !locked && (
          <TextItems
            text={selected}
            onChange={onChange}
            openSheet={openSheet}
          />
        )}
        {selected.kind === "logo" && !locked && canSave && (
          <BarButton label="Replace" icon={ImageUp} onClick={onReplaceLogo} />
        )}
        <BarButton
          label="Position"
          icon={Move}
          onClick={() => openSheet("position")}
        />
      </div>
      {/* Pinned so it never scrolls or clips away at 360px. */}
      <div className="border-border ml-1 shrink-0 border-l pl-2">
        <BarButton label="Done" icon={Check} onClick={onDone} />
      </div>
    </>
  );
}

function sheetTitle(sheet: SheetId | null, selected: Element | undefined) {
  if (!sheet) return "";
  return FIELD_SHEETS.includes(sheet) && selected
    ? `${SHEET_TITLE[sheet]}: ${elementName(selected)}`
    : SHEET_TITLE[sheet];
}

/**
 * The canvas and the page's bottom padding are sized from the bar's real
 * height (it grows with the safe area and the notice line), so it is
 * published rather than guessed.
 */
function usePublishBarHeight(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const root = document.documentElement;
    const publish = () =>
      root.style.setProperty("--designer-bar", `${node.offsetHeight}px`);
    publish();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(publish);
    observer?.observe(node);
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--designer-bar");
    };
  }, [ref]);
}

function SheetBody({
  sheet,
  sheets,
}: {
  sheet: SheetId | null;
  sheets: Sheets;
}) {
  return sheet ? sheets[sheet] : null;
}

/**
 * Canva-style bottom bar for phones. What it offers follows the selection;
 * the bottom sheets render the same panels the desktop side column uses, so
 * every edit still goes through the designer's single update path.
 */
export function PhoneEditorBar({
  selected,
  canSave,
  sheets,
  rendering,
  printing,
  saving,
  printDisabled,
  printBlocker,
  sheetRequest,
  onChange,
  onDone,
  onRender,
  onPrint,
  onLogoFile,
}: {
  selected: Element | undefined;
  /** True for a saved booth: Print test and logo upload need somewhere to go. */
  canSave: boolean;
  sheets: Sheets;
  rendering: boolean;
  printing: boolean;
  saving: boolean;
  printDisabled: boolean;
  printBlocker: string;
  /** The sheet the chip's More menu last asked for. */
  sheetRequest: SheetRequest;
  onChange: Change;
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
  usePublishBarHeight(nav);
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const selectedId = selected?.id;
  const [seenId, setSeenId] = useState(selectedId);
  const [seenRequest, setSeenRequest] = useState(sheetRequest.count);

  // Sheets belong to one selection, so a changed selection closes them; the
  // chip's More menu is the only way back into the new field's sheet.
  if (seenId !== selectedId) {
    setSeenId(selectedId);
    setSheet(null);
    setNotice("");
  }
  if (seenRequest !== sheetRequest.count) {
    setSeenRequest(sheetRequest.count);
    if (sheetRequest.sheet && selected) setSheet(sheetRequest.sheet);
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
        <div className="flex items-stretch gap-1 px-2 py-1">
          {selected ? (
            <SelectedItems
              selected={selected}
              canSave={canSave}
              onChange={onChange}
              onDone={onDone}
              openSheet={openSheet}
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
        <SheetBody sheet={shown} sheets={sheets} />
      </PhoneSheet>
    </>
  );
}
