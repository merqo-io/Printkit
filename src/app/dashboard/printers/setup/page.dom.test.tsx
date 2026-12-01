// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => ({ user: { id: "vendor-1" } }),
}));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: async () => [
    { id: "loc-1", label: "Stall", source_ref: "stall" },
  ],
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("./setup-wizard", () => ({
  CloudPollSetup: () => null,
  VendorCloudSetup: () => null,
  BridgeSetup: () => null,
}));

import PrinterSetupPage from "./page";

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
  return PrinterSetupPage({ searchParams: Promise.resolve(searchParams) });
}

it("calls notFound for an unknown printer model", async () => {
  await expect(
    open({ location: "loc-1", model: "no-such-printer" }),
  ).rejects.toThrow("not found");
});

it("calls notFound when no model is given", async () => {
  await expect(open({ location: "loc-1" })).rejects.toThrow("not found");
});

it("calls notFound for a booth the vendor does not own", async () => {
  await expect(
    open({ location: "other", model: "niimbot-b1" }),
  ).rejects.toThrow("not found");
});
