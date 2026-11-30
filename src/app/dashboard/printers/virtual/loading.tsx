import { Skeleton } from "@merqo/ui/primitives";

/** Holds the Virtual printer page's shape while the server reads its data. */
export default function VirtualPrinterLoading() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Skeleton className="h-4 w-20" />
        <Skeleton className="mt-3 h-9 w-48" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-11 w-64" />
    </div>
  );
}
