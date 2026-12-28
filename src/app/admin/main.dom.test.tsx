// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/lib/admin/access", () => ({
  requireAdmin: async () => ({ user: { id: "admin" } }),
}));
vi.mock("@/lib/admin/overview", () => ({
  getOverview: async () => ({
    failed: 0,
    stuck: 0,
    unrouted: 0,
    received: 0,
    printed: 0,
    printers: null,
    vendors: null,
    shops: { failed: null, stuck: null, unrouted: null },
    people: { emails: null, vendorIds: new Set() },
  }),
}));
vi.mock("@/lib/admin/support", () => ({
  listSupportLabels: async () => ({ rows: [], total: 0 }),
  listOfflinePrinters: async () => ({ rows: [], total: 0 }),
  vendorNames: async () => new Map(),
}));
vi.mock("@/lib/admin/bench", () => ({
  BENCH_LABEL_MAX: 128,
  BOOTH_NOT_FOUND: "Booth not found.",
  listBenchBooths: async () => ({ status: "ok", booths: [] }),
}));
vi.mock("@/lib/admin/activity", () => ({
  listActivity: async () => ({ rows: [], total: 0 }),
  latestActivity: async () => [],
}));
vi.mock("@/lib/admin/showcase", () => ({
  listShowcaseVendors: async () => ({ status: "ok", accounts: [] }),
}));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: async () => [],
}));
vi.mock("@/lib/admin/vendors", () => ({
  listVendors: async () => ({ rows: [], total: 0 }),
  loadVendor: async () => null,
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/admin",
}));

import { AdminFrame } from "./admin-frame";
import AdminLoading from "./loading";
import OverviewPage from "./page";
import ActivityLoading from "./activity/loading";
import ActivityPage from "./activity/page";
import VendorsLoading from "./vendors/loading";
import VendorsPage from "./vendors/page";
import VendorLoading from "./vendors/[id]/loading";
import VendorPage from "./vendors/[id]/page";
import SupportLoading from "./support/loading";
import SupportPage from "./support/page";
import BenchLoading from "./bench/loading";
import BenchPage from "./bench/page";
import VirtualPrinterLoading from "./virtual-printer/loading";
import VirtualPrinterPage from "./virtual-printer/page";

const PAGES: [string, () => ReactNode | Promise<ReactNode>][] = [
  ["overview", OverviewPage],
  ["overview loading", AdminLoading],
  ["activity", () => ActivityPage({ searchParams: Promise.resolve({}) })],
  ["activity loading", ActivityLoading],
  ["vendors", () => VendorsPage({ searchParams: Promise.resolve({}) })],
  ["vendors loading", VendorsLoading],
  ["vendor", () => VendorPage({ params: Promise.resolve({ id: "v1" }) })],
  ["vendor loading", VendorLoading],
  ["support", () => SupportPage({ searchParams: Promise.resolve({}) })],
  ["support loading", SupportLoading],
  ["bench", BenchPage],
  ["bench loading", BenchLoading],
  ["virtual printer", VirtualPrinterPage],
  ["virtual printer loading", VirtualPrinterLoading],
];

describe.each(PAGES)("%s", (_name, page) => {
  it("has exactly one main landmark inside the frame", async () => {
    const { container } = render(
      <AdminFrame hubHref="https://hub.test/admin" account={null}>
        {await page()}
      </AdminFrame>,
    );
    expect(container.querySelectorAll("main")).toHaveLength(1);
  });
});
