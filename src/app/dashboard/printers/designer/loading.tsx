import { Skeleton } from "@merqo/ui/primitives";

/** Holds the Designer page's shape while the server reads its data. */
export default function DesignerLoading() {
  return (
    <div role="status" aria-label="Loading" className="space-y-6">
      <div>
        <Skeleton className="h-4 w-20" />
        <Skeleton className="mt-3 h-9 w-48" />
        <Skeleton className="mt-3 h-4 w-80 max-w-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Skeleton className="h-[28rem] lg:h-[calc(100dvh-24rem)] lg:min-h-[20rem]" />
          <Skeleton className="h-72 lg:h-[calc(100dvh-24rem)] lg:min-h-[20rem]" />
        </div>
      </div>
    </div>
  );
}
