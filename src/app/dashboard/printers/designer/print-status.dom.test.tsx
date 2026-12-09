// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PrinterStatusPill } from "./print-status";

describe("printer status pill re-check", () => {
  it("spins the refresh icon and blocks repeat taps while checking", () => {
    const onCheckAgain = vi.fn();
    render(
      <PrinterStatusPill
        hasPrinter
        offline
        checking
        onCheckAgain={onCheckAgain}
      />,
    );
    const button = screen.getByRole("button", { name: "Check again" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("aria-busy", "true");
    button.focus();
    fireEvent.click(button);
    expect(button).toHaveFocus();
    expect(button.querySelector("svg")?.getAttribute("class")).toMatch(
      /animate-spin.*motion-reduce:animate-none/,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking printer status",
    );
    fireEvent.click(button);
    expect(onCheckAgain).not.toHaveBeenCalled();
  });

  it("is still and clickable when idle", () => {
    const onCheckAgain = vi.fn();
    render(
      <PrinterStatusPill hasPrinter offline onCheckAgain={onCheckAgain} />,
    );
    const button = screen.getByRole("button", { name: "Check again" });
    expect(button).not.toHaveAttribute("aria-disabled");
    expect(button.querySelector("svg")?.getAttribute("class")).not.toMatch(
      /animate-spin/,
    );
    fireEvent.click(button);
    expect(onCheckAgain).toHaveBeenCalledTimes(1);
  });
});
