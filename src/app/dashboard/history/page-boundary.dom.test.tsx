// @vitest-environment jsdom
import * as React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: vi.fn().mockResolvedValue({
    supabase: {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({ neq: () => Promise.resolve({ count: 2 }) }),
          }),
        }),
      }),
    },
    user: { id: "vendor-1" },
  }),
}));
vi.mock("@/lib/print-history", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/print-history")>()),
  listPrintHistoryPage: vi.fn().mockResolvedValue({
    nextCursor: "next-page",
    jobs: [
      {
        id: "job-test",
        vendor_id: "vendor-1",
        job_type: "label",
        location_id: null,
        print_locations: null,
        payload: {},
        status: "printed",
        source_kit: "printkit-test",
        source_ref: "test-1",
        created_at: "2026-08-22T10:00:00.123456+00:00",
        printed_at: "2026-08-22T10:00:05Z",
      },
      {
        id: "job-null",
        vendor_id: "vendor-1",
        job_type: "label",
        location_id: null,
        print_locations: null,
        payload: null,
        status: "failed",
        failure_reason: null,
        source_kit: "qkit",
        source_ref: "order-9",
        created_at: "2026-08-22T09:00:00Z",
        printed_at: null,
      },
    ],
  }),
}));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: vi.fn().mockResolvedValue([]),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../auto-refresh", () => ({ AutoRefresh: () => null }));

import HistoryPage from "./page";

/**
 * Server Component output is serialised to the browser. Any function prop on
 * a component element (as opposed to a host tag) that the page itself builds
 * is a candidate for "Functions cannot be passed directly to Client
 * Components", which production reports as React error #441.
 */
/** next/link is a forwardRef object, not a bare function, but equally unserialisable. */
function isUnserialisable(value: unknown): boolean {
  if (typeof value === "function") return true;
  return (
    typeof value === "object" &&
    value !== null &&
    "$$typeof" in value &&
    !React.isValidElement(value)
  );
}

function functionProps(node: React.ReactNode, path = "page"): string[] {
  if (!React.isValidElement(node)) return [];
  const element = node as React.ReactElement<Record<string, unknown>>;
  const found: string[] = [];
  const isComponent = typeof element.type !== "string";
  for (const [key, value] of Object.entries(element.props)) {
    if (key === "children") continue;
    if (isComponent && isUnserialisable(value)) {
      found.push(`${path}.${key}`);
    }
  }
  React.Children.forEach(element.props.children as React.ReactNode, (child) =>
    found.push(...functionProps(child, `${path}>`)),
  );
  return found;
}

describe("HistoryPage server/client boundary", () => {
  it("passes no function props to components", async () => {
    const tree = await HistoryPage({ searchParams: Promise.resolve({}) });
    expect(functionProps(tree)).toEqual([]);
  });

  it("renders a test print and a null-payload failed job in cards and table", async () => {
    render(await HistoryPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getAllByText("Test print")).toHaveLength(2);
    expect(screen.getAllByText("Not given").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("navigation", { name: "Filter labels" }),
    ).toBeTruthy();
  });
});
