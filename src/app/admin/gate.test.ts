import { describe, it, expect, vi, beforeEach } from "vitest";

const { getUser, getAal, listFactors, membership, reads } = vi.hoisted(() => ({
  getUser: vi.fn(),
  getAal: vi.fn(),
  listFactors: vi.fn(),
  membership: vi.fn(),
  reads: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerClient: async () => ({
    auth: {
      getUser,
      mfa: { getAuthenticatorAssuranceLevel: getAal, listFactors },
    },
  }),
  createServiceClient: async () => {
    const query = {
      eq: () => query,
      gte: () => query,
      order: () => query,
      limit: () => query,
      maybeSingle: membership,
    };
    return { from: () => ({ select: () => query }) };
  },
}));
vi.mock("@/lib/printers", () => ({
  getPrinterByLocation: reads,
  createPrinter: reads,
}));
vi.mock("@/lib/print-locations", () => ({ listActiveLocations: reads }));
vi.mock("@/app/actions/auth", () => ({ signOutAction: vi.fn() }));
vi.mock("@/lib/admin/overview", () => ({
  // Every figure unread is a shape the page can draw.
  getOverview: async () => {
    await reads();
    return {
      failed: null,
      stuck: null,
      unrouted: null,
      received: null,
      printed: null,
      printers: null,
      vendors: null,
      shops: { failed: null, stuck: null, unrouted: null },
      people: { emails: null, vendorIds: new Set() },
    };
  },
}));
vi.mock("@/lib/admin/activity", () => ({
  listActivity: reads,
  latestActivity: reads,
}));
vi.mock("@/lib/admin/support", () => ({
  listSupportLabels: reads,
  listOfflinePrinters: reads,
  vendorNames: reads,
}));
vi.mock("@/lib/admin/bench", () => ({
  BENCH_LABEL_MAX: 128,
  BOOTH_NOT_FOUND: "Booth not found.",
  listBenchBooths: reads,
  findBenchBooth: reads,
  insertBenchBooth: reads,
  updateBenchBooth: reads,
  removeBenchBooth: reads,
}));
vi.mock("@/lib/admin/vendors", () => ({
  listVendors: reads,
  // Null is the page's "could not load" state.
  loadVendor: async () => {
    await reads();
    return null;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

import AdminLayout from "./layout";
import OverviewPage, { generateMetadata as overviewTitle } from "./page";
import ActivityPage, {
  generateMetadata as activityTitle,
} from "./activity/page";
import SupportPage, { generateMetadata as supportTitle } from "./support/page";
import BenchPage, { generateMetadata as benchTitle } from "./bench/page";
import {
  createBoothAction,
  deleteBoothAction,
  renameBoothAction,
} from "./bench/actions";
import VirtualPrinterPage, {
  generateMetadata as virtualPrinterTitle,
} from "./virtual-printer/page";
import {
  sendBenchTestPrint,
  startVirtualPrinter,
} from "./virtual-printer/actions";
import VendorsPage, { generateMetadata as vendorsTitle } from "./vendors/page";
import VendorPage, {
  generateMetadata as vendorTitle,
} from "./vendors/[id]/page";
import MfaLayout from "../mfa/layout";
import MfaPage, { generateMetadata as mfaTitle } from "../mfa/page";

const BOOTH = "8a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";

// Each entry point is called on its own, so a page leaning on its layout fails.
const ADMIN_ENTRIES: [string, () => Promise<unknown>][] = [
  ["admin layout", () => AdminLayout({ children: null })],
  ["/admin", () => OverviewPage()],
  [
    "/admin/activity",
    () => ActivityPage({ searchParams: Promise.resolve({}) }),
  ],
  ["/admin/vendors", () => VendorsPage({ searchParams: Promise.resolve({}) })],
  [
    "/admin/vendors/[id]",
    () => VendorPage({ params: Promise.resolve({ id: BOOTH }) }),
  ],
  ["/admin/support", () => SupportPage({ searchParams: Promise.resolve({}) })],
  ["/admin/bench", () => BenchPage()],
  ["create bench booth", () => createBoothAction("Desk")],
  ["rename bench booth", () => renameBoothAction(BOOTH, "Desk")],
  ["delete bench booth", () => deleteBoothAction(BOOTH)],
  ["/admin/virtual-printer", () => VirtualPrinterPage()],
  ["start virtual printer", () => startVirtualPrinter(BOOTH)],
  ["send bench test print", () => sendBenchTestPrint(BOOTH, "label")],
];
const MFA_ENTRIES: [string, () => Promise<unknown>][] = [
  ["mfa layout", () => MfaLayout({ children: null })],
  ["/mfa", () => MfaPage()],
];

const TITLES: [string, () => Promise<{ title?: unknown }>][] = [
  ["Admin overview", overviewTitle],
  ["Admin activity", activityTitle],
  ["Admin vendors", vendorsTitle],
  ["Admin vendor", vendorTitle],
  ["Admin support", supportTitle],
  ["Admin bench booths", benchTitle],
  ["Admin virtual printer", virtualPrinterTitle],
  ["Two-step sign-in", mfaTitle],
];

const aal = (currentLevel: string) => ({
  data: { currentLevel },
  error: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  membership.mockResolvedValue({ data: { user_id: "u1" }, error: null });
  getAal.mockResolvedValue(aal("aal2"));
  listFactors.mockResolvedValue({ data: { totp: [], all: [] }, error: null });
  reads.mockResolvedValue({
    status: "ok",
    total: 0,
    entries: [],
    booths: [],
  });
});

const DENIED: [string, () => void][] = [
  [
    "a signed-out visitor",
    () => getUser.mockResolvedValue({ data: { user: null } }),
  ],
  [
    "a failed sign-in lookup",
    () => getUser.mockRejectedValue(new Error("network")),
  ],
  [
    "a non-admin",
    () => membership.mockResolvedValue({ data: null, error: null }),
  ],
  [
    "a membership lookup error",
    () =>
      membership.mockResolvedValue({ data: null, error: { message: "boom" } }),
  ],
  [
    "a membership lookup that throws",
    () => membership.mockRejectedValue(new Error("boom")),
  ],
];

const BELOW_AAL2: [string, () => void][] = [
  ["aal1", () => getAal.mockResolvedValue(aal("aal1"))],
  [
    "an aal lookup error",
    () =>
      getAal.mockResolvedValue({
        data: { currentLevel: "aal2" },
        error: { message: "boom" },
      }),
  ],
  [
    "an aal lookup that throws",
    () => getAal.mockRejectedValue(new Error("boom")),
  ],
];

describe.each([...ADMIN_ENTRIES, ...MFA_ENTRIES])("%s", (_name, enter) => {
  it.each(DENIED)("is a 404 for %s", async (_case, arrange) => {
    arrange();
    await expect(enter()).rejects.toThrow("404");
    expect(reads).not.toHaveBeenCalled();
  });
});

describe.each(TITLES)("the %s title", (title, generate) => {
  it.each(DENIED)("is not given to %s", async (_case, arrange) => {
    arrange();
    await expect(generate()).rejects.toThrow("404");
  });

  it("is the page title for an admin", async () => {
    expect((await generate()).title).toBe(title);
  });
});

describe.each(ADMIN_ENTRIES)("%s second factor", (_name, enter) => {
  it.each(BELOW_AAL2)("sends %s to /mfa", async (_case, arrange) => {
    arrange();
    await expect(enter()).rejects.toThrow("redirect /mfa");
    expect(reads).not.toHaveBeenCalled();
  });

  it("opens for an admin at aal2", async () => {
    await expect(enter()).resolves.toBeTruthy();
  });
});

describe("/mfa below aal2", () => {
  it("stays on the page at aal1", async () => {
    getAal.mockResolvedValue(aal("aal1"));
    await expect(MfaPage()).resolves.toBeTruthy();
  });

  it("moves an admin already at aal2 on to /admin", async () => {
    await expect(MfaPage()).rejects.toThrow("redirect /admin");
  });

  it("shows an error instead of offering setup when factors cannot load", async () => {
    getAal.mockResolvedValue(aal("aal1"));
    listFactors.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(MfaPage()).rejects.toThrow("sign-in factors");
  });
});
