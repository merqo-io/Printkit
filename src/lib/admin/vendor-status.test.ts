import { describe, expect, it } from "vitest";
import { statusRank, vendorStatus, type VendorSignals } from "./vendor-status";

const NOW = new Date("2026-12-25T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

const status = (over: Partial<VendorSignals>) =>
  vendorStatus(
    {
      needsAttention: false,
      firstBoothAt: ago(30 * DAY),
      hasPrinter: true,
      recentJobs: 0,
      ...over,
    },
    NOW,
  );

describe("vendorStatus", () => {
  it("puts attention before everything else", () => {
    expect(
      status({ needsAttention: true, firstBoothAt: null, recentJobs: 5 }),
    ).toBe("attention");
  });

  it("is stuck without a booth, even with recent jobs", () => {
    expect(status({ firstBoothAt: null, recentJobs: 5 })).toBe("stuck");
  });

  it("is stuck without a printer from the third day", () => {
    expect(status({ firstBoothAt: ago(3 * DAY), hasPrinter: false })).toBe(
      "stuck",
    );
    expect(status({ firstBoothAt: ago(3 * DAY - 1), hasPrinter: false })).toBe(
      "new",
    );
    expect(
      status({
        firstBoothAt: ago(3 * DAY),
        hasPrinter: false,
        recentJobs: 1,
      }),
    ).toBe("stuck");
  });

  it("is healthy with a recent job, even when new", () => {
    expect(status({ recentJobs: 1 })).toBe("healthy");
    expect(status({ firstBoothAt: ago(DAY), recentJobs: 1 })).toBe("healthy");
  });

  it("is new for under three days, then quiet", () => {
    expect(status({ firstBoothAt: ago(3 * DAY - 1) })).toBe("new");
    expect(status({ firstBoothAt: ago(3 * DAY) })).toBe("quiet");
  });

  it("ranks the most urgent first", () => {
    const order = ["attention", "stuck", "quiet", "new", "healthy"] as const;
    expect(order.map(statusRank)).toEqual([0, 1, 2, 3, 4]);
  });
});
