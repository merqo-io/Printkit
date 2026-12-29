import { ListSkeleton } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";
import { AdminMain } from "../admin-main";

export default function AdminBenchLoading() {
  return (
    <AdminMain>
      <Skeleton className="h-9 w-48" />
      <div className="mt-8 space-y-6 lg:grid lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
        <Skeleton className="h-28 w-full" />
        <ListSkeleton rows={3} />
      </div>
    </AdminMain>
  );
}
