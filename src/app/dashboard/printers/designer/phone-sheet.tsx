import { useRef, type ReactNode } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@merqo/ui/primitives";

/**
 * Bottom sheet for the phone editor. It is the shared Dialog anchored to the
 * bottom edge, so Esc, backdrop tap, focus trapping and focus return come
 * from the same primitive as the rest of the app.
 */
export function PhoneSheet({
  title,
  fallbackFocus,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  /** Where focus lands when the control that opened the sheet is gone. */
  fallbackFocus?: () => HTMLElement | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  // The sheets are opened from bar buttons rather than a Dialog trigger, so
  // Radix has nothing to hand focus back to unless we remember the opener.
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={() => {
          opener.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = opener.current?.isConnected
            ? opener.current
            : fallbackFocus?.();
          target?.focus();
        }}
        showCloseButton={false}
        aria-describedby={undefined}
        data-phone-sheet
        className="top-auto! bottom-0! left-0! max-h-[85dvh] w-full max-w-full! translate-x-0! translate-y-0! gap-3 overflow-y-auto rounded-t-2xl rounded-b-none p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <DialogHeader className="flex-row items-center justify-between gap-2">
          <DialogTitle>{title}</DialogTitle>
          <DialogClose asChild>
            <Button type="button" variant="outline" className="h-11">
              Close
            </Button>
          </DialogClose>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
