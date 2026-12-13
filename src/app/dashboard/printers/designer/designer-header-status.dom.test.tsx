// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DesignerHeaderStatus } from "./designer-header-status";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const one = [{ id: "a", label: "Kopitiam Cart" }];

describe("designer header status", () => {
  it("shows the booth name, a dot separator and the printer status", () => {
    render(
      <DesignerHeaderStatus
        booths={one}
        locationId="a"
        hasPrinter
        offline={false}
      />,
    );
    expect(screen.getByTestId("booth-name")).toHaveTextContent("Kopitiam Cart");
    expect(screen.getByTestId("booth-name")).toHaveAttribute(
      "title",
      "Kopitiam Cart",
    );
    expect(screen.getByRole("status")).toHaveTextContent("online");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("offers a booth select when the vendor has several booths", () => {
    render(
      <DesignerHeaderStatus
        booths={[...one, { id: "b", label: "Stall" }]}
        locationId="a"
        hasPrinter
        offline={false}
      />,
    );
    expect(screen.queryByTestId("booth-name")).toBeNull();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
  });

  it("rechecks an offline printer on a timer and on request", () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <DesignerHeaderStatus booths={one} locationId="a" hasPrinter offline />,
    );
    router.refresh.mockClear();
    vi.advanceTimersByTime(15_000);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(router.refresh).toHaveBeenCalledTimes(2);
    unmount();
    vi.advanceTimersByTime(30_000);
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  it("does not poll or offer a retry for an online printer", () => {
    vi.useFakeTimers();
    render(
      <DesignerHeaderStatus
        booths={one}
        locationId="a"
        hasPrinter
        offline={false}
      />,
    );
    vi.advanceTimersByTime(60_000);
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  });
});
