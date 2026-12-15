import { ListSkeleton, PageContainer } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

/** Holds the History page's shape while the server reads its data. */
export default function HistoryLoading() {
  return (
    <PageContainer>
      <Skeleton className="h-4 w-20" />
      <Skeleton className="mt-3 h-9 w-48" />
      <Skeleton className="mt-3 h-4 w-5/6 sm:w-80" />
      <ListSkeleton rows={5} className="mt-8" />
    </PageContainer>
  );
}
