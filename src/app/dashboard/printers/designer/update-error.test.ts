import { describe, expect, it } from "vitest";
import { rejectedEditMessage } from "./update-error";

describe("rejectedEditMessage", () => {
  it("explains a size outside the allowed range", () => {
    expect(rejectedEditMessage([{ message: "x", path: ["widthMm"] }])).toMatch(
      /20 to 200 mm wide/,
    );
    expect(rejectedEditMessage([{ message: "x", path: ["heightMm"] }])).toMatch(
      /500 mm long/,
    );
  });

  it("explains margins that leave no area", () => {
    expect(rejectedEditMessage([{ message: "x", path: ["marginMm"] }])).toMatch(
      /margins leave no printable area/i,
    );
  });

  it("falls back to the printable-margins message", () => {
    expect(
      rejectedEditMessage([{ message: "Element extends outside" }]),
    ).toMatch(/outside the printable margins/);
  });
});
