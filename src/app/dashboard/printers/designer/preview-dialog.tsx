import Image from "next/image";
import { FormError } from "@merqo/ui";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@merqo/ui/primitives";

export function PreviewDialog({
  open,
  onOpenChange,
  rendering,
  rendered,
  error,
  widthMm,
  heightMm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rendering: boolean;
  rendered: string | null;
  error: string;
  widthMm: number;
  heightMm: number;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Print preview</DialogTitle>
          <DialogDescription>
            This uses the printer renderer and does not print.
          </DialogDescription>
        </DialogHeader>
        <div
          aria-live="polite"
          className="bg-muted flex min-h-24 items-center justify-center rounded-lg p-4"
        >
          {rendering && (
            <p className="text-muted-foreground text-sm">Rendering…</p>
          )}
          {rendered && !rendering && (
            <Image
              unoptimized
              src={rendered}
              width={320}
              height={Math.max(1, Math.round((320 * heightMm) / widthMm))}
              alt="Rendered sample sticker"
              className="h-auto max-w-full bg-white [image-rendering:pixelated]"
            />
          )}
        </div>
        <FormError message={error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Close
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
