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
    return null;
  },
  VendorCloudSetup: () => null,
  BridgeSetup: () => null,
}));

import PrinterSetupPage from "./page";

beforeEach(() => {
  m.printer.mockResolvedValue(null);
  m.has.mockResolvedValue(false);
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

it("names the virtual printer without a brand", async () => {
  expect(await titleFor("virtual")).toBe("Set up the Virtual printer");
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

it("tells the cloud setup when the booth already has an address", async () => {
  m.printer.mockResolvedValue({ id: "p1", catalog_id: "star-mc-label2" });
  m.has.mockResolvedValue(true);
  await open({ location: "loc-1", model: "star-mc-label2" });
  expect(m.cloudProps).toHaveBeenLastCalledWith(
    expect.objectContaining({ addressMade: true }),
  );
});

it("treats a printer without a saved address as not set up", async () => {
  m.printer.mockResolvedValue({ id: "p1", catalog_id: "star-mc-label2" });
  m.has.mockResolvedValue(false);
  await open({ location: "loc-1", model: "star-mc-label2" });
  expect(m.cloudProps).toHaveBeenLastCalledWith(
    expect.objectContaining({ addressMade: false }),
  );
});

it("ignores a printer of a different model", async () => {
  m.printer.mockResolvedValue({ id: "p1", catalog_id: "other" });
  await open({ location: "loc-1", model: "star-mc-label2" });
  expect(m.has).not.toHaveBeenCalled();
});
