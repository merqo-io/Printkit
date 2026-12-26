"use client";

import Link from "next/link";
import { SegmentedControl } from "@merqo/ui";

export type LabelFilter = "all" | "failed" | "unrouted";

/**
 * The All / Failed / Needs a booth switch. A client component because `next/link` is a
 * plain function when imported in a Server Component, and a function prop
 * cannot cross into the client `SegmentedControl`; imported here, `Link` is
 * already on the client side of the boundary.
 */
export function HistoryFilter({ filter }: { filter: LabelFilter }) {
  return (
    <SegmentedControl
      ariaLabel="Filter labels"
      LinkComponent={Link}
      className="mb-4"
      options={[
        {
          label: "All labels",
          href: "/dashboard/history",
          selected: filter === "all",
        },
        {
          label: "Failed",
          href: "/dashboard/history?status=failed",
          selected: filter === "failed",
        },
        {
          label: "Needs a booth",
          href: "/dashboard/history?unrouted=1",
          selected: filter === "unrouted",
        },
      ]}
    />
  );
}
