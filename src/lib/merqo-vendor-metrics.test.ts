import { describe, it, expect } from "vitest";
import {
  computeVendorMetrics,
  sevenDayWindowStart,
} from "./merqo-vendor-metrics";

const NOW = Date.parse("2026-12-23T01:00:00Z");

describe("sevenDayWindowStart", () => {
  it("opens at Singapore midnight six days before today", () => {
    expect(sevenDayWindowStart(NOW)).toBe("2026-12-16T16:00:00.000Z");
  });

  it("moves on at Singapore midnight, not UTC midnight", () => {
    expect(sevenDayWindowStart(Date.parse("2026-12-22T15:59:59.999Z"))).toBe(
      "2026-12-15T16:00:00.000Z",
    );
    expect(sevenDayWindowStart(Date.parse("2026-12-22T16:00:00Z"))).toBe(
      "2026-12-16T16:00:00.000Z",
    );
  });
});

describe("computeVendorMetrics", () => {
  const none = {
    printerCount: 0,
    hasJobs: false,
    printed7d: 0,
    failed7d: 0,
  };

  it("is empty for a vendor with no printer and no job", () => {
    expect(computeVendorMetrics(none, NOW).metrics).toEqual([]);
  });

  it("reports zeros once a printer is set up", () => {
    const { metrics } = computeVendorMetrics({ ...none, printerCount: 1 }, NOW);
    expect(metrics.map((m) => m.value)).toEqual(["0", "0", "1"]);
  });

  it("reports a vendor who has jobs but no printer", () => {
    const { metrics } = computeVendorMetrics(
      { ...none, hasJobs: true, printed7d: 4 },
      NOW,
    );
    expect(metrics.map((m) => m.value)).toEqual(["4", "0", "0"]);
  });
});
