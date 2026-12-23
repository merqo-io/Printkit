"use client";

import { useRouter } from "next/navigation";
import { DataTablePager } from "@merqo/ui";

export function ActivityPager({
  page,
  pageCount,
  query,
}: {
  page: number;
  pageCount: number;
  query: string;
}) {
  const router = useRouter();
  return (
    <DataTablePager
      page={page}
      pageCount={pageCount}
      onPageChange={(next) => {
        const params = new URLSearchParams(query);
        params.set("page", String(next));
        router.push(`/admin/activity?${params}`);
      }}
    />
  );
}
