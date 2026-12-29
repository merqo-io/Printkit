import { ListSkeleton, PageContainer } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

/** Holds the History page's shape while the server reads its data. */
export default function HistoryLoading() {
  return (
    <PageContainer>
      <Skeleton className="h-4 w-20" />
      <Skeleton className="mt-3 h-9 w-48" />
      <Skeleton className="mt-3 h-4 w-5/6 sm:w-80" />
      <div className="mt-8 flex gap-2">
        <Skeleton className="h-11 flex-1" />
        <Skeleton className="h-11 w-20" />
      </div>
      <Skeleton className="mt-4 h-11 w-80 max-w-full" />
      <ListSkeleton rows={5} className="mt-4" />
    </PageContainer>
  );
}
