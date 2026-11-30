"use client";

import Link from "next/link";
import { SegmentedControl } from "@merqo/ui";

/**
 * The All / Needs a booth switch. A client component because `next/link` is a
 * plain function when imported in a Server Component, and a function prop
 * cannot cross into the client `SegmentedControl`; imported here, `Link` is
 * already on the client side of the boundary.
 */
export function HistoryFilter({ unrouted }: { unrouted: boolean }) {
  return (
    <SegmentedControl
      ariaLabel="Filter labels"
      LinkComponent={Link}
      className="mb-4"
      options={[
        {
          label: "All labels",
          href: "/dashboard/history",
          selected: !unrouted,
        },
        {
          label: "Needs a booth",
          href: "/dashboard/history?unrouted=1",
          selected: unrouted,
        },
      ]}
    />
  );
}
