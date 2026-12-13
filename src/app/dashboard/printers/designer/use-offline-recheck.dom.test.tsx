// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
import { useOfflineRecheck } from "./use-offline-recheck";

describe("useOfflineRecheck", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("keeps reporting checking for 600ms even when the refresh is instant", () => {
    const { result } = renderHook(() => useOfflineRecheck(true));
    expect(result.current.checking).toBe(false);
    refresh.mockClear();
    act(() => result.current.recheck());
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(result.current.checking).toBe(true);
    act(() => {
      vi.advanceTimersByTime(599);
    });
    expect(result.current.checking).toBe(true);
    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(result.current.checking).toBe(false);
  });

  it("restarts the hold when asked again", () => {
    const { result } = renderHook(() => useOfflineRecheck(true));
    act(() => result.current.recheck());
    act(() => {
      vi.advanceTimersByTime(400);
    });
    act(() => result.current.recheck());
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current.checking).toBe(true);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.checking).toBe(false);
  });

  it("polls only while offline", () => {
    renderHook(() => useOfflineRecheck(false));
    act(() => {
      vi.advanceTimersByTime(16_000);
    });
    expect(refresh).not.toHaveBeenCalled();
    renderHook(() => useOfflineRecheck(true));
    refresh.mockClear();
    act(() => {
      vi.advanceTimersByTime(16_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("skips polling ticks while the tab is hidden", () => {
    renderHook(() => useOfflineRecheck(true));
    refresh.mockClear();
    const visibility = vi
      .spyOn(document, "hidden", "get")
      .mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(45_000);
    });
    expect(refresh).not.toHaveBeenCalled();
    visibility.mockRestore();
  });
});
