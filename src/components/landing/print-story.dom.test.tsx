// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { PrintStory } from "./print-story";
import { PRINT_DELAY_MS } from "./story-state";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubMedia(reduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("reduce") ? reduced : false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe("PrintStory", () => {
  it("starts on step 1 with the printer unpaired", () => {
    stubMedia(false);
    render(<PrintStory />);
    expect(
      screen.getByRole("button", { name: "Connect printer" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "1 Pair" })).toHaveAttribute(
      "aria-current",
      "step",
    );
  });

  it("plays pair, order, print and history across both screens", () => {
    stubMedia(false);
    vi.useFakeTimers();
    render(<PrintStory />);

    fireEvent.click(screen.getByRole("button", { name: "Connect printer" }));
    expect(
      screen.getByText("Waiting for the next order from qkit."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(screen.getByText("Queued")).toBeInTheDocument();
    expect(screen.getAllByText("Order sent").length).toBeGreaterThan(0);

    act(() => {
      vi.advanceTimersByTime(PRINT_DELAY_MS);
    });
    expect(screen.getByText("Printed")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open history" }));
    expect(screen.getByText("History")).toBeInTheDocument();
    expect(screen.getAllByText("Printed").length).toBeGreaterThan(1);

    fireEvent.click(screen.getByRole("button", { name: "Play it again" }));
    expect(
      screen.getByRole("button", { name: "Connect printer" }),
    ).toBeInTheDocument();
  });

  it("jumps to a step from the stepper", () => {
    stubMedia(false);
    render(<PrintStory />);
    fireEvent.click(screen.getByRole("button", { name: "4 History" }));
    expect(screen.getByRole("button", { name: "4 History" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(screen.getByText("History")).toBeInTheDocument();
  });

  it("switches the visible device from the tab list", () => {
    stubMedia(false);
    render(<PrintStory />);
    const phone = screen.getByRole("tab", { name: /Customer's phone/ });
    fireEvent.click(phone);
    expect(phone).toHaveAttribute("aria-selected", "true");
  });

  it("shows the finished story at once under reduced motion", () => {
    stubMedia(true);
    render(<PrintStory />);
    expect(screen.getByText("History")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Connect printer" }),
    ).toBeNull();
  });
});
