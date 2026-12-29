// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { loadVendor } = vi.hoisted(() => ({ loadVendor: vi.fn() }));
vi.mock("@/lib/admin/access", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/admin/vendors", () => ({ loadVendor }));

import type { VendorDetail } from "@/lib/admin/vendors";
import AdminVendorDetailPage from "./page";

const ID = "8a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";
const AT = "2026-12-01T02:00:00Z";

const printer = (over: object) => ({
  id: "p",
  location_id: "b",
  display_name: "Counter",
  catalog_id: "niimbot-b1",
  connector: "bridge",
  last_seen_at: null,
  ...over,
});
const booth = (id: string, printers: ReturnType<typeof printer>[]) => ({
  id,
  label: `Booth ${id}`,
  source_kit: "qkit",
  active: true,
  created_at: AT,
  printers,
});

const vendor: VendorDetail = {
  id: ID,
  email: "vendor+a@example.test",
  name: "vendor+a@example.test",
  plan: { kind: "paid" },
  attention: { failed: 1, stuck: 3, unrouted: 0 },
  status: "attention",
  reason: "1 job failed in the last 24 hours",
  firstBoothAt: AT,
  booths: [
    booth("one", [
      printer({ id: "1", last_seen_at: new Date().toISOString() }),
    ]),
    booth("two", [printer({ id: "2", last_seen_at: AT })]),
    booth("three", [printer({ id: "3", connector: "vendor_cloud" })]),
    booth("four", []),
  ],
  printerCount: 3,
  recentJobCount: 9,
  jobs: [
    {
      id: "j1",
      status: "failed",
      source_kit: "qkit",
      failure_reason: "printer_offline",
      location_id: "one",
      created_at: AT,
      booth: "Booth one",
    },
  ],
  activity: [],
};

const open = async () =>
  render(await AdminVendorDetailPage({ params: Promise.resolve({ id: ID }) }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("/admin/vendors/[id]", () => {
  it("shows the facts, what needs attention and both panels", async () => {
    loadVendor.mockResolvedValue(vendor);
    const { container } = await open();
    const text = container.textContent;
    expect(text).toContain("1 print job failed in the last 24 hours");
    expect(text).toContain("3 print jobs stuck waiting to print right now");
    expect(text).not.toContain("no matching booth");
    expect(text).toContain("Counter (NIIMBOT B1): online");
    expect(text).toContain("offline, last seen");
    expect(text).toContain("does not report whether it is online");
    expect(text).toContain("No printer");
    expect(text).toContain("The printer was offline.");
    expect(screen.getByRole("link", { name: "Paid" })).toHaveAttribute(
      "href",
      expect.stringMatching(/\/admin\/vendors\/vendor%2Ba%40example\.test$/),
    );
    expect(screen.getByRole("link", { name: "All activity" })).toHaveAttribute(
      "href",
      `/admin/activity?vendor=${ID}`,
    );
  });

  it.each([
    [
      { failed: 2, stuck: 0, unrouted: 1 },
      [
        "2 print jobs failed in the last 24 hours",
        "1 print job waiting with no matching booth right now",
      ],
    ],
    [
      { failed: 0, stuck: 1, unrouted: 2 },
      [
        "1 print job stuck waiting to print right now",
        "2 print jobs waiting with no matching booth right now",
      ],
    ],
  ])("counts print jobs, not labels: %j", async (attention, lines) => {
    loadVendor.mockResolvedValue({ ...vendor, attention });
    const { container } = await open();
    for (const line of lines) expect(container.textContent).toContain(line);
    expect(screen.getByRole("link", { name: lines[1] })).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/admin\/support\?view=unrouted&vendor=/),
    );
  });

  // A receipt is a print job too, so no reason may call it a label.
  it.each([
    "expired",
    "printer_offline",
    "driver_error",
    "device_reported_error",
    "cancelled",
    "unrouted",
    null,
  ])("describes a %s failure without calling it a label", async (reason) => {
    loadVendor.mockResolvedValue({
      ...vendor,
      attention: { failed: 0, stuck: 0, unrouted: 0 },
      booths: [],
      jobs: [{ ...vendor.jobs[0], failure_reason: reason }],
    });
    const { container } = await open();
    expect(container.textContent).not.toMatch(/label/i);
  });

  it.each(["No booth yet", "No printer set up"])(
    "lists a stuck vendor's reason: %s",
    async (reason) => {
      loadVendor.mockResolvedValue({
        ...vendor,
        status: "stuck",
        reason,
        attention: { failed: 0, stuck: 0, unrouted: 0 },
      });
      await open();
      expect(screen.getByText(reason)).toBeInTheDocument();
      expect(
        screen.queryByText("Nothing needs attention."),
      ).not.toBeInTheDocument();
    },
  );

  it("adds no status item for a vendor who is not stuck", async () => {
    loadVendor.mockResolvedValue({
      ...vendor,
      status: "quiet",
      reason: "No print jobs in the last 14 days",
      attention: { failed: 0, stuck: 0, unrouted: 0 },
    });
    await open();
    expect(screen.getByText("Nothing needs attention.")).toBeInTheDocument();
    expect(
      screen.queryByText("No print jobs in the last 14 days"),
    ).not.toBeInTheDocument();
  });

  it("keeps an event pass and its end date in one element", async () => {
    loadVendor.mockResolvedValue({
      ...vendor,
      plan: { kind: "pass", endsAt: "2026-12-29T02:00:00Z" },
    });
    await open();
    const link = screen.getByRole("link", { name: /Event pass until/ });
    expect(link.children).toHaveLength(1);
    expect(link).toHaveTextContent("Event pass until 29 Dec 2026");
  });

  it("is not found for an unknown vendor", async () => {
    loadVendor.mockResolvedValue(undefined);
    await expect(open()).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it("says it could not load, rather than not found", async () => {
    loadVendor.mockRejectedValue(new Error("boom"));
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(/could not load/i);
    expect(screen.queryByText("Booths and printers")).not.toBeInTheDocument();
  });
});
