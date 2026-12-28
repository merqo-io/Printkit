import { describe, it, expect } from "vitest";
import { failureReasonText } from "./failure-reason-copy";

const REASONS = [
  "expired",
  "printer_offline",
  "driver_error",
  "device_reported_error",
  "cancelled",
  null,
  "something_new",
];

describe("failureReasonText", () => {
  it.each(REASONS)("tells a label with reason %s to use Reprint", (reason) => {
    const text = failureReasonText(reason);
    expect(text).toMatch(/press Reprint/i);
    expect(text).not.toMatch(/print again|another test/i);
  });

  it.each([...REASONS, "unrouted"])(
    "sends a test print with reason %s back to Printers",
    (reason) => {
      const text = failureReasonText(reason, true);
      expect(text).toMatch(/Send another test from Printers\.$/);
      expect(text).not.toMatch(/Reprint/);
    },
  );

  it("does not blame the paper for an unconfirmed label", () => {
    expect(failureReasonText("device_reported_error")).toContain(
      "It may have printed.",
    );
  });

  it("has its own sentence for an unrouted order", () => {
    expect(failureReasonText("unrouted")).toMatch(
      /No booth matched this order/,
    );
  });
});

describe("cancelled copy", () => {
  it.each([false, true])(
    "does not claim the vendor cancelled (test print: %s)",
    (testPrint) => {
      const text = failureReasonText("cancelled", testPrint);
      expect(text).not.toContain("You cancelled");
      expect(text).toMatch(/^This label was cancelled\./);
    },
  );
});
