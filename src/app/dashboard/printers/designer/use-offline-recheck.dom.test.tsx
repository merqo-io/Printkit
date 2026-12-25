// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const checkSession = vi.hoisted(() => vi.fn());
vi.mock("../../bridge/bridge-helpers", () => ({ checkSession }));

import {
  BridgeContext,
  useBridge,
  type PairState,
} from "../../bridge/bridge-context";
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

function inBridge(state: PairState, paused = false) {
  return function Bridge({ children }: { children: ReactNode }) {
    const inert = useBridge();
    return (
      <BridgeContext.Provider value={{ ...inert, state, paused }}>
        {children}
      </BridgeContext.Provider>
    );
  };
}

describe.each([
  ["connected", false],
  ["paused", true],
])("useOfflineRecheck on a %s bridge", (_, paused) => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
    checkSession.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  const mount = () =>
    renderHook(() => useOfflineRecheck(true), {
      wrapper: inBridge("connected", paused),
    });
  const settle = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("polls and rechecks once the session and terms are confirmed", async () => {
    checkSession.mockResolvedValue("ok");
    const { result } = mount();
    await settle(0);
    expect(checkSession).toHaveBeenCalledWith({ gate: true });
    refresh.mockClear();
    await settle(15_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => result.current.recheck());
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it.each(["signed-out", "unknown"])(
    "never refreshes when the check answers %s",
    async (answer) => {
      checkSession.mockResolvedValue(answer);
      const { result } = mount();
      await settle(15_000);
      await act(async () => result.current.recheck());
      await settle(1_000);
      expect(checkSession).toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
      expect(result.current.checking).toBe(false);
    },
  );
});

it("refreshes without a probe when no printer is connected", () => {
  refresh.mockClear();
  checkSession.mockReset();
  const { result } = renderHook(() => useOfflineRecheck(true), {
    wrapper: inBridge("unpaired"),
  });
  act(() => result.current.recheck());
  expect(refresh).toHaveBeenCalled();
  expect(checkSession).not.toHaveBeenCalled();
});
