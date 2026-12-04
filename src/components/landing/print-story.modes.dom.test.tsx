// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  wide: false,
  reduced: false,
  followStep: vi.fn(),
  scrollStep: null as null | ((n: number) => void),
}));

vi.mock("@merqo/ui", async (importOriginal) => {
  const React = await import("react");
  const real = await importOriginal<typeof import("@merqo/ui")>();
  return {
    ...real,
    useWide: () => mocks.wide,
    usePrefersReducedMotion: () => mocks.reduced,
    DeviceStory: (props: React.ComponentProps<typeof real.DeviceStory>) => {
      mocks.scrollStep = props.onScrollStep;
      React.useImperativeHandle(props.ref, () => ({
        followStep: mocks.followStep,
      }));
      return React.createElement(real.DeviceStory, {
        ...props,
        ref: undefined,
      });
    },
  };
});

import { PrintStory } from "./print-story";
import { PRINT_DELAY_MS } from "./story-state";

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  mocks.wide = false;
  mocks.reduced = false;
  mocks.followStep.mockClear();
});

describe("PrintStory on a wide page", () => {
  it("follows each act with the page and lets scrolling drive the screens", () => {
    mocks.wide = true;
    render(<PrintStory />);
    fireEvent.click(screen.getByRole("button", { name: "Connect printer" }));
    expect(mocks.followStep).toHaveBeenCalledWith(2);

    act(() => mocks.scrollStep?.(4));
    expect(screen.getByRole("button", { name: "4 History" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(screen.getAllByText("Printed").length).toBeGreaterThan(0);
  });

  it("keeps the print timer when the page crosses the breakpoint", () => {
    vi.useFakeTimers();
    mocks.wide = true;
    const { rerender } = render(<PrintStory />);
    fireEvent.click(screen.getByRole("button", { name: "Connect printer" }));
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    act(() => {
      vi.advanceTimersByTime(PRINT_DELAY_MS - 300);
    });
    mocks.wide = false;
    rerender(<PrintStory />);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByText("Printed")).toBeInTheDocument();
  });
});

describe("PrintStory with reduced motion", () => {
  it("lands on the final step with the tabs still usable", () => {
    mocks.reduced = true;
    render(<PrintStory />);
    expect(screen.getByRole("button", { name: "4 History" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    fireEvent.click(screen.getByRole("button", { name: "1 Pair" }));
    expect(
      screen.getByRole("button", { name: "Connect printer" }),
    ).toBeInTheDocument();
  });

  it("does not scroll the page to follow a tap", () => {
    mocks.reduced = true;
    mocks.wide = true;
    render(<PrintStory />);
    fireEvent.click(screen.getByRole("button", { name: "1 Pair" }));
    fireEvent.click(screen.getByRole("button", { name: "Connect printer" }));
    expect(mocks.followStep).not.toHaveBeenCalled();
  });
});

describe("PrintStory while the print is pending", () => {
  it("rewinds and cancels the print when a step is tapped", () => {
    vi.useFakeTimers();
    render(<PrintStory />);
    fireEvent.click(screen.getByRole("button", { name: "Connect printer" }));
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    fireEvent.click(screen.getByRole("button", { name: "1 Pair" }));
    act(() => {
      vi.advanceTimersByTime(PRINT_DELAY_MS * 2);
    });
    expect(
      screen.getByRole("button", { name: "Connect printer" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Printed")).not.toBeInTheDocument();
  });
});
