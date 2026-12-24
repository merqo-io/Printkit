import { describe, it, expect, vi, afterEach } from "vitest";
import { startTicker, type TickerWorker } from "./ticker";

afterEach(() => vi.useRealTimers());

function fakeWorker() {
  const worker: TickerWorker & { messages: unknown[]; terminated: boolean } = {
    messages: [],
    terminated: false,
    onmessage: null,
    postMessage(message) {
      this.messages.push(message);
    },
    terminate() {
      this.terminated = true;
    },
  };
  return worker;
}

describe("startTicker", () => {
  it("ticks immediately, then on every worker message", () => {
    const worker = fakeWorker();
    const onTick = vi.fn();
    const stop = startTicker(onTick, 3000, () => worker);

    expect(onTick).toHaveBeenCalledTimes(1);
    expect(worker.messages).toEqual([{ type: "start", ms: 3000 }]);

    worker.onmessage?.({ data: "tick" });
    worker.onmessage?.({ data: "tick" });
    expect(onTick).toHaveBeenCalledTimes(3);

    stop();
    expect(worker.messages.at(-1)).toEqual({ type: "stop" });
    expect(worker.terminated).toBe(true);
  });

  it("falls back to a main-thread interval without a worker", () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const stop = startTicker(onTick, 3000, () => null);

    vi.advanceTimersByTime(6000);
    expect(onTick).toHaveBeenCalledTimes(3);

    stop();
    vi.advanceTimersByTime(6000);
    expect(onTick).toHaveBeenCalledTimes(3);
  });

  it("falls back when creating the worker throws", () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const stop = startTicker(onTick, 1000, () => {
      throw new Error("blocked");
    });
    vi.advanceTimersByTime(2000);
    expect(onTick).toHaveBeenCalledTimes(3);
    stop();
  });
});
