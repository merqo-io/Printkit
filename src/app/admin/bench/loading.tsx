import { ListSkeleton } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

export default function AdminBenchLoading() {
  return (
    <>
      <Skeleton className="h-9 w-48" />
      <ListSkeleton rows={3} className="mt-8" />
    </>
  );
}
