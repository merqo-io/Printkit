export type TickerWorker = {
  postMessage(message: { type: "start" | "stop"; ms?: number }): void;
  terminate(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
};

/**
 * Calls `onTick` every `intervalMs`, immediately first. Prefers a worker
 * clock so a backgrounded tab keeps ticking; without Worker support (or if
 * creating one throws) it falls back to a main-thread interval. Returns a
 * stop function.
 */
export function startTicker(
  onTick: () => void,
  intervalMs: number,
  createWorker: () => TickerWorker | null,
): () => void {
  onTick();

  let worker: TickerWorker | null = null;
  try {
    worker = createWorker();
  } catch {
    worker = null;
  }

  if (worker) {
    const active = worker;
    active.onmessage = () => onTick();
    active.postMessage({ type: "start", ms: intervalMs });
    return () => {
      active.postMessage({ type: "stop" });
      active.terminate();
    };
  }

  const handle = setInterval(onTick, intervalMs);
  return () => clearInterval(handle);
}

export function createBrowserTickWorker(): TickerWorker | null {
  if (typeof Worker === "undefined") return null;
  return new Worker(
    new URL("./tick-worker.ts", import.meta.url),
  ) as unknown as TickerWorker;
}
