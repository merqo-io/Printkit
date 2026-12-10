import {
  useEffect,
  useId,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Italic,
  Lock,
  LockOpen,
  Minus,
  Move,
  MoreHorizontal,
  Palette,
  Plus,
  Trash2,
  Type,
  Underline,
} from "lucide-react";
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@merqo/ui/primitives";
import type { StickerTemplate } from "@/lib/sticker-template";
import { deleteBlockedReason, elementName } from "./element-name";
import { stepFontSize } from "./element-edit";
import { placeToolbar } from "./toolbar-placement";
import { PhoneChipContext, type FieldSheet } from "./use-phone";

type Element = StickerTemplate["elements"][number];

const alignments = [
  ["left", "Align text left", AlignLeft],
  ["center", "Align text center", AlignCenter],
  ["right", "Align text right", AlignRight],
] as const;

const button =
  "focus-visible:ring-ring hover:bg-muted inline-flex size-8 items-center justify-center rounded-md focus-visible:ring-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-pressed:bg-foreground aria-pressed:text-background pointer-coarse:size-10";

function ToolButton({
  label,
  title,
  icon: Icon,
  pressed,
  blockedReason,
  onClick,
}: {
  label: string;
  title?: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  pressed?: boolean;
  /** Keeps the button focusable (unlike `disabled`) so the reason is reachable. */
  blockedReason?: string;
  onClick: () => void;
}) {
  const reasonId = useId();
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={blockedReason || title || label}
        aria-pressed={pressed}
        aria-disabled={blockedReason ? true : undefined}
        aria-describedby={blockedReason ? reasonId : undefined}
        onClick={blockedReason ? undefined : onClick}
        className={cn(button)}
      >
        <Icon aria-hidden={true} className="size-4" />
      </button>
      {blockedReason && (
        <span id={reasonId} className="sr-only">
          {blockedReason}
        </span>
      )}
    </>
  );
}

/** Phone chip button: a tap target with its name written out, since touch has no tooltips. */
function ChipButton({
  label,
  ariaLabel,
  icon: Icon,
  blockedReason,
  onClick,
  onBlocked,
}: {
  label: string;
  ariaLabel?: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  blockedReason?: string;
  onClick: () => void;
  /** Tapping a blocked button explains itself; touch has no hover to do it. */
  onBlocked?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-disabled={blockedReason ? true : undefined}
      onClick={blockedReason ? onBlocked : onClick}
      className="focus-visible:ring-ring hover:bg-muted inline-flex h-11 items-center gap-1 rounded-md px-2 text-xs font-medium focus-visible:ring-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
    >
      <Icon aria-hidden={true} className="size-4" />
      {label}
    </button>
  );
}

const menuItem = "pointer-coarse:min-h-11";
/** Grouped style toggles and alignments sit tighter (40px) so the menu scrolls less on a phone. */
const groupedItem = "pointer-coarse:min-h-10";

/** A checkable menu entry; the shared menu has no checkbox item, so the role and tick are set here. */
function ToggleItem({
  label,
  icon: Icon,
  on,
  onToggle,
}: {
  label: string;
  icon: ComponentType<{ "aria-hidden"?: boolean }>;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <DropdownMenuItem
      role="menuitemcheckbox"
      aria-checked={on}
      className={groupedItem}
      onSelect={onToggle}
    >
      <Icon aria-hidden={true} />
      {label}
      {on && <Check aria-hidden="true" className="ml-auto" />}
    </DropdownMenuItem>
  );
}

/**
 * Every action for the selected element in one menu. Items that need room
 * (text style, colour, position) hand off to the bottom bar's sheets.
 */
function MoreMenu({
  element,
  blocked,
  onChange,
  onRemove,
  openSheet,
}: ControlsProps & { openSheet: (sheet: FieldSheet) => void }) {
  const name = elementName(element);
  const locked = Boolean(element.locked);
  const text = element.kind === "logo" ? null : element;
  // Radix returns focus to the trigger as the menu closes, which would race
  // the sheet's own focus handling; sheet hand-offs skip that return.
  const handingOff = useRef(false);
  const handOff = (sheet: FieldSheet) => {
    handingOff.current = true;
    openSheet(sheet);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`More options for ${name}`}
          className="focus-visible:ring-ring hover:bg-muted inline-flex h-11 items-center gap-1 rounded-md px-2 text-xs font-medium focus-visible:ring-2"
        >
          <MoreHorizontal aria-hidden="true" className="size-4" />
          More
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        collisionPadding={8}
        className="max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-56 overflow-y-auto"
        onCloseAutoFocus={(event) => {
          if (!handingOff.current) return;
          handingOff.current = false;
          event.preventDefault();
        }}
      >
        <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
        {text && !locked && (
          <>
            <DropdownMenuItem
              className={menuItem}
              onSelect={() => handOff("textStyle")}
            >
              <Type aria-hidden="true" />
              Text style
            </DropdownMenuItem>
            <DropdownMenuItem
              className={menuItem}
              onSelect={() => handOff("textColor")}
            >
              <Palette aria-hidden="true" />
              Text colour
            </DropdownMenuItem>
            <ToggleItem
              label="Bold"
              icon={Bold}
              on={text.bold}
              onToggle={() => onChange({ bold: !text.bold })}
            />
            <ToggleItem
              label="Italic"
              icon={Italic}
              on={text.italic === true}
              onToggle={() => onChange({ italic: text.italic !== true })}
            />
            <ToggleItem
              label="Underline"
              icon={Underline}
              on={text.underline === true}
              onToggle={() => onChange({ underline: text.underline !== true })}
            />
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={text.align}
              onValueChange={(align) =>
                onChange({ align: align as "left" | "center" | "right" })
              }
            >
              {alignments.map(([value, label, Icon]) => (
                <DropdownMenuRadioItem
                  key={value}
                  value={value}
                  className={groupedItem}
                >
                  <Icon aria-hidden="true" />
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          className={menuItem}
          onSelect={() => handOff("position")}
        >
          <Move aria-hidden="true" />
          Position
        </DropdownMenuItem>
        <DropdownMenuItem
          className={menuItem}
          onSelect={() => onChange({ locked: !locked })}
        >
          {locked ? (
            <LockOpen aria-hidden="true" />
          ) : (
            <Lock aria-hidden="true" />
          )}
          {locked ? "Unlock" : "Lock"}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={menuItem}
          disabled={Boolean(blocked)}
          title={blocked || undefined}
          onSelect={onRemove}
        >
          <Trash2 aria-hidden="true" />
          Delete
          {blocked && (
            <span className="text-muted-foreground ml-1 text-xs">
              ({blocked})
            </span>
          )}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const Divider = () => (
  <span aria-hidden="true" className="bg-border mx-0.5 h-5 w-px" />
);

type ControlsProps = {
  element: Element;
  blocked: string;
  onChange: (values: Partial<Element>) => void;
  onRemove: () => void;
};

function ChipControls({
  element,
  blocked,
  onChange,
  onRemove,
  openSheet,
}: ControlsProps & { openSheet: (sheet: FieldSheet) => void }) {
  const name = elementName(element);
  const [explain, setExplain] = useState(false);
  return (
    <>
      {element.locked && (
        <ChipButton
          label="Unlock"
          icon={Lock}
          onClick={() => onChange({ locked: false })}
        />
      )}
      <ChipButton
        label="Delete"
        ariaLabel={`Delete ${name}`}
        icon={Trash2}
        blockedReason={blocked}
        onClick={onRemove}
        onBlocked={() => setExplain(true)}
      />
      <span
        role="status"
        className="text-muted-foreground max-w-48 text-xs whitespace-normal empty:hidden"
      >
        {explain && blocked}
      </span>
      <MoreMenu
        element={element}
        blocked={blocked}
        onChange={onChange}
        onRemove={onRemove}
        openSheet={openSheet}
      />
    </>
  );
}

function DesktopControls({
  element,
  blocked,
  onChange,
  onRemove,
}: ControlsProps) {
  const locked = Boolean(element.locked);
  const text = element.kind === "logo" ? null : element;
  const name = elementName(element);
  return (
    <>
      {locked ? (
        <ToolButton
          label="Unlock to edit"
          title="Locked. Unlock to edit."
          icon={Lock}
          onClick={() => onChange({ locked: false })}
        />
      ) : (
        text && (
          <>
            <ToolButton
              label="Decrease font size"
              icon={Minus}
              onClick={() =>
                onChange({ fontSizeMm: stepFontSize(text.fontSizeMm, -1) })
              }
            />
            <output
              aria-label="Font size in millimetres"
              className="min-w-9 text-center text-xs tabular-nums"
            >
              {text.fontSizeMm.toFixed(1)}
            </output>
            <ToolButton
              label="Increase font size"
              icon={Plus}
              onClick={() =>
                onChange({ fontSizeMm: stepFontSize(text.fontSizeMm, 1) })
              }
            />
            <Divider />
            <ToolButton
              label="Toggle bold"
              icon={Bold}
              pressed={text.bold}
              onClick={() => onChange({ bold: !text.bold })}
            />
            <ToolButton
              label="Toggle italic"
              icon={Italic}
              pressed={text.italic === true}
              onClick={() => onChange({ italic: text.italic !== true })}
            />
            <ToolButton
              label="Toggle underline"
              icon={Underline}
              pressed={text.underline === true}
              onClick={() => onChange({ underline: text.underline !== true })}
            />
            <Divider />
            {alignments.map(([value, label, Icon]) => (
              <ToolButton
                key={value}
                label={label}
                icon={Icon}
                pressed={text.align === value}
                onClick={() => onChange({ align: value })}
              />
            ))}
          </>
        )
      )}
      {(locked || text) && <Divider />}
      <ToolButton
        label={`Delete ${name}`}
        title={`Delete ${name}`}
        icon={Trash2}
        blockedReason={blocked}
        onClick={onRemove}
      />
    </>
  );
}

/**
 * Quick controls floating above the selected element. Only the controls that
 * apply to the element show; a locked element offers just Unlock and a
 * disabled Delete so nothing can be edited by accident.
 */
export function ElementToolbar({
  element,
  canRemove,
  onChange,
  onRemove,
}: {
  element: Element;
  canRemove: boolean;
  onChange: (values: Partial<Element>) => void;
  onRemove: () => void;
}) {
  const phone = useContext(PhoneChipContext);
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{
    left: number;
    top: number;
    maxWidth?: number;
  } | null>(null);
  const name = elementName(element);
  const blocked = deleteBlockedReason(element, canRemove ? 2 : 1);

  function measure() {
    const node = ref.current;
    const canvas = node?.offsetParent;
    const area = canvas?.closest("section");
    const target = canvas?.querySelector(`[data-element-id="${element.id}"]`);
    if (!node) return;
    // Without layout (no offset parent) the toolbar still has to be reachable.
    if (!canvas || !area || !target) {
      setPlace((prev) => prev ?? { left: 0, top: 0 });
      return;
    }
    const origin = canvas.getBoundingClientRect();
    const next = placeToolbar({
      element: target.getBoundingClientRect(),
      toolbar: { width: node.offsetWidth, height: node.offsetHeight },
      visible: area.getBoundingClientRect(),
      origin,
    });
    setPlace((prev) =>
      prev &&
      prev.left === next.left &&
      prev.top === next.top &&
      prev.maxWidth === next.maxWidth
        ? prev
        : next,
    );
  }

  // Placement depends on layout (zoom, scroll, wrapping), so it is re-read
  // after every render and on scroll or resize rather than derived from props.
  useLayoutEffect(measure);
  useEffect(() => {
    const area = ref.current?.offsetParent?.closest("section");
    window.addEventListener("resize", measure);
    area?.addEventListener("scroll", measure);
    return () => {
      window.removeEventListener("resize", measure);
      area?.removeEventListener("scroll", measure);
    };
  });

  return (
    <div
      ref={ref}
      role="group"
      aria-label={`Quick edit ${name}`}
      data-element-toolbar
      className="bg-popover text-popover-foreground absolute z-20 flex w-max flex-nowrap items-center gap-0.5 overflow-x-auto overscroll-x-contain rounded-lg border p-1 shadow-md [scrollbar-width:none] [&>*]:shrink-0"
      style={{
        left: place?.left ?? 0,
        top: place?.top ?? 0,
        maxWidth: place?.maxWidth,
        visibility: place ? "visible" : "hidden",
      }}
    >
      {phone ? (
        <ChipControls
          key={element.id}
          element={element}
          blocked={blocked}
          onChange={onChange}
          onRemove={onRemove}
          openSheet={phone.openSheet}
        />
      ) : (
        <DesktopControls
          element={element}
          blocked={blocked}
          onChange={onChange}
          onRemove={onRemove}
        />
      )}
    </div>
  );
}
