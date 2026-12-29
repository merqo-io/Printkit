import { ListSkeleton, PageContainer } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

/** Holds the History page's shape while the server reads its data. */
export default function HistoryLoading() {
  return (
    <PageContainer>
      {/* Each block is as tall as the line or control it stands in for, and
          spaced the same, so nothing moves when the page replaces it. */}
      <div className="mb-7">
        <Skeleton className="mb-1.5 h-4 w-20" />
        <Skeleton className="h-7 w-48 sm:h-8" />
        <Skeleton className="mt-2 h-5 w-5/6 sm:w-80" />
      </div>
      <div className="mb-4 flex gap-2">
        <Skeleton className="h-11 flex-1" />
        <Skeleton className="h-11 w-20" />
      </div>
      {/* The filter grows to 44px targets on touch screens. */}
      <Skeleton className="mb-4 h-9.5 w-full sm:w-80 pointer-coarse:h-12.5" />
      <ListSkeleton rows={5} />
    </PageContainer>
  );
}
