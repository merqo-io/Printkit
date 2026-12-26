import { ListSkeleton } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";
import { AdminMain } from "../admin-main";

export default function AdminSupportLoading() {
  return (
    <AdminMain>
      <Skeleton className="h-9 w-48" />
      <ListSkeleton rows={3} className="mt-8" />
    </AdminMain>
  );
}
