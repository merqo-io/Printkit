// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => ({ user: { id: "vendor-1" } }),
}));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: async () => [
    { id: "loc-1", label: "Stall", source_ref: "stall" },
  ],
}));
const m = vi.hoisted(() => ({
  printer: vi.fn(),
  has: vi.fn(),
  cloudProps: vi.fn(),
}));
vi.mock("@/lib/printers", () => ({ getPrinterByLocation: m.printer }));
vi.mock("@/lib/device-credentials", () => ({ hasDeviceCredential: m.has }));
const labelAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vendor-entitlement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vendor-entitlement")>()),
  vendorHasLabelAccess: labelAccess,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("./setup-wizard", () => ({
  CloudPollSetup: (props: unknown) => {
    m.cloudProps(props);
    return <div data-testid="cloud-setup" />;
  },
  VendorCloudSetup: () => null,
  BridgeSetup: () => null,
}));

import PrinterSetupPage from "./page";

beforeEach(() => {
  m.printer.mockResolvedValue(null);
  m.has.mockResolvedValue(false);
  labelAccess.mockResolvedValue(true);
});
afterEach(() => vi.clearAllMocks());

async function titleFor(model: string) {
  render(
    await PrinterSetupPage({
      searchParams: Promise.resolve({ location: "loc-1", model }),
    }),
  );
  return screen.getByRole("heading", { level: 1 }).textContent;
}

it("names a real printer by brand and model", async () => {
  expect(await titleFor("niimbot-b1")).toMatch(/^Set up the NIIMBOT /);
});

it("calls notFound for a dev-only model", async () => {
  await expect(titleFor("virtual")).rejects.toThrow("not found");
});

async function open(searchParams: { location?: string; model?: string }) {
  const page = await PrinterSetupPage({
    searchParams: Promise.resolve(searchParams),
  });
  render(page);
}

it("calls notFound for an unknown printer model", async () => {
  await expect(
    open({ location: "loc-1", model: "no-such-printer" }),
  ).rejects.toThrow("not found");
});

it("calls notFound when no model is given", async () => {
  await expect(open({ location: "loc-1" })).rejects.toThrow("not found");
});

it("redirects a booth the vendor does not own to the add-printer page", async () => {
  await expect(
    open({ location: "other", model: "niimbot-b1" }),
  ).rejects.toThrow("redirect:/dashboard/printers/new");
});

async function cloudStateFor(lastSeen: string | null, hasCredential: boolean) {
  m.printer.mockResolvedValue({
    id: "p1",
    catalog_id: "star-mc-label2",
    last_seen_at: lastSeen,
  });
  m.has.mockResolvedValue(hasCredential);
  await open({ location: "loc-1", model: "star-mc-label2" });
  return m.cloudProps.mock.lastCall?.[0];
}

it("tells the cloud setup when an address was made but never used", async () => {
  expect(await cloudStateFor(null, true)).toMatchObject({
    cloudState: "address_made",
    lastSeenAt: null,
  });
});

it("tells the cloud setup when the printer has connected before", async () => {
  const seen = "2026-09-22T00:00:00.000Z";
  expect(await cloudStateFor(seen, true)).toMatchObject({
    cloudState: "seen",
    lastSeenAt: seen,
  });
});

it("treats a printer without a saved address as not set up", async () => {
  expect(await cloudStateFor("2026-09-22T00:00:00.000Z", false)).toMatchObject({
    cloudState: "none",
  });
});

it("ignores a printer of a different model", async () => {
  m.printer.mockResolvedValue({ id: "p1", catalog_id: "other" });
  await open({ location: "loc-1", model: "star-mc-label2" });
  expect(m.has).not.toHaveBeenCalled();
});

it("warns a vendor without label access and keeps the setup steps", async () => {
  labelAccess.mockResolvedValue(false);
  await open({ location: "loc-1", model: "star-mc-label2" });
  expect(labelAccess).toHaveBeenCalledWith("vendor-1");
  expect(
    screen.getByText(/needs a paid plan or an active event pass/),
  ).toBeVisible();
  expect(screen.getByTestId("cloud-setup")).toBeInTheDocument();
});

it.each([true, null])(
  "shows no plan notice when access is %s",
  async (value) => {
    labelAccess.mockResolvedValue(value);
    await open({ location: "loc-1", model: "star-mc-label2" });
    expect(
      screen.queryByText(/needs a paid plan or an active event pass/),
    ).not.toBeInTheDocument();
  },
);

it("asks to replace only a printer of another model", async () => {
  m.printer.mockResolvedValue({
    id: "p1",
    catalog_id: "niimbot-b1",
    connector: "bridge",
    display_name: "Booth printer",
  });
  await open({ location: "loc-1", model: "star-mc-label2" });
  expect(m.cloudProps.mock.lastCall?.[0]).toMatchObject({
    replacing: {
      id: "p1",
      name: "NIIMBOT B1",
      connector: "bridge",
      boothLabel: "Stall",
    },
  });
});

it("asks nothing for the same model", async () => {
  m.printer.mockResolvedValue({ id: "p1", catalog_id: "star-mc-label2" });
  await open({ location: "loc-1", model: "star-mc-label2" });
  expect(m.cloudProps.mock.lastCall?.[0]).toMatchObject({ replacing: null });
});
