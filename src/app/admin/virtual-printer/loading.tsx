import { Skeleton } from "@merqo/ui/primitives";

export default function AdminVirtualPrinterLoading() {
  return (
    <div className="space-y-6">
      <div>
        <Skeleton className="h-9 w-48" />
        <Skeleton className="mt-3 h-4 w-5/6 sm:w-96" />
      </div>
      <Skeleton className="h-11 w-64" />
    </div>
  );
}
