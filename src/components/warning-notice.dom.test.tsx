// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { WarningNotice } from "./warning-notice";

describe("WarningNotice", () => {
  it("is a static note in the warning tint, not a live region", () => {
    render(<WarningNotice className="mt-6">Careful</WarningNotice>);
    const note = screen.getByRole("note");
    expect(note).toHaveClass("border-warning/45", "bg-warning/12", "mt-6");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
