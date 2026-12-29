// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const checkSession = vi.hoisted(() => vi.fn());
vi.mock("./bridge/bridge-helpers", () => ({ checkSession }));

import {
  BridgeContext,
  useBridge,
  type PairState,
} from "./bridge/bridge-context";
import { AutoRefresh } from "./auto-refresh";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => state === "hidden",
  });
}

describe("AutoRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
    checkSession.mockReset();
    setVisibility("visible");
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not refresh on mount, the page has just rendered", () => {
    render(<AutoRefresh />);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes every 60 seconds while visible", () => {
    render(<AutoRefresh />);
    act(() => vi.advanceTimersByTime(59_999));
    expect(refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(60_000));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("does not refresh while the tab is hidden", () => {
    render(<AutoRefresh />);
    setVisibility("hidden");
    act(() => vi.advanceTimersByTime(90_000));
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes when the window regains focus", () => {
    render(<AutoRefresh />);
    act(() => vi.advanceTimersByTime(5_000));
    window.dispatchEvent(new Event("focus"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes once when focus and visibilitychange fire together", () => {
    render(<AutoRefresh />);
    act(() => vi.advanceTimersByTime(5_000));
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stops everything on unmount", () => {
    const { unmount } = render(<AutoRefresh />);
    unmount();
    act(() => vi.advanceTimersByTime(60_000));
    window.dispatchEvent(new Event("focus"));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes without a session check when no printer is connected", () => {
    render(<AutoRefresh />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(checkSession).not.toHaveBeenCalled();
  });
});

function InBridge({ state, paused }: { state: PairState; paused?: boolean }) {
  const inert = useBridge();
  return (
    <BridgeContext.Provider value={{ ...inert, state, paused: !!paused }}>
      <AutoRefresh />
    </BridgeContext.Provider>
  );
}

describe("AutoRefresh with a connected bridge", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
    checkSession.mockReset().mockResolvedValue("ok");
    setVisibility("visible");
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const tick = () => act(() => vi.advanceTimersByTimeAsync(60_000));

  it("refreshes when the session is confirmed", async () => {
    render(<InBridge state="connected" />);
    await tick();
    expect(checkSession).toHaveBeenCalledWith({ gate: true });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each(["signed-out", "unknown"])(
    "does not refresh when the check answers %s",
    async (answer) => {
      checkSession.mockResolvedValue(answer);
      render(<InBridge state="connected" />);
      await tick();
      expect(checkSession).toHaveBeenCalledTimes(1);
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it("checks the session while the bridge is paused", async () => {
    checkSession.mockResolvedValue("signed-out");
    render(<InBridge state="connected" paused />);
    await tick();
    expect(checkSession).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("uses the bridge state at tick time, not the one at mount", async () => {
    checkSession.mockResolvedValue("signed-out");
    const { rerender } = render(<InBridge state="unpaired" />);
    rerender(<InBridge state="connected" />);
    await tick();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("skips the refresh when unmounted during the check", async () => {
    let answer: (value: string) => void = () => {};
    checkSession.mockReturnValue(
      new Promise<string>((resolve) => {
        answer = resolve;
      }),
    );
    const { unmount } = render(<InBridge state="connected" />);
    await tick();
    unmount();
    await act(async () => answer("ok"));
    expect(refresh).not.toHaveBeenCalled();
  });
});
