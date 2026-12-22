import { PageContainer } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

/** Holds the Designer page's shape while the server reads its data. */
export default function DesignerLoading() {
  return (
    <PageContainer className="space-y-6" role="status" aria-label="Loading">
      <div>
        <Skeleton className="h-4 w-20" />
        <Skeleton className="mt-3 h-9 w-48" />
        <Skeleton className="mt-3 h-4 w-5/6 sm:w-80" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Skeleton className="h-[28rem] lg:h-[calc(100dvh-24rem)] lg:min-h-[20rem]" />
          <Skeleton className="h-72 lg:h-[calc(100dvh-24rem)] lg:min-h-[20rem]" />
        </div>
      </div>
    </PageContainer>
  );
}
