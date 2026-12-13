import { PageContainer } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

/** Holds the Virtual printer page's shape while the server reads its data. */
export default function VirtualPrinterLoading() {
  return (
    <PageContainer width="form" className="space-y-6">
      <div>
        <Skeleton className="h-4 w-20" />
        <Skeleton className="mt-3 h-9 w-48" />
        <Skeleton className="mt-3 h-4 w-5/6 sm:w-96" />
      </div>
      <Skeleton className="h-11 w-64" />
    </PageContainer>
  );
}
