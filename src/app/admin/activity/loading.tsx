import { ListSkeleton } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";

export default function ActivityLoading() {
  return (
    <>
      <Skeleton className="h-9 w-40" />
      <Skeleton className="mt-6 h-11 w-full" />
      <ListSkeleton rows={5} label="Loading activity" className="mt-6" />
    </>
  );
}
