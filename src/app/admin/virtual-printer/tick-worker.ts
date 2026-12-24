/// <reference lib="webworker" />

// Dedicated workers keep their timers at full rate while the owning tab is
// hidden, unlike main-thread timers which browsers align to 1s and, after
// about five minutes hidden, throttle to once a minute. The worker only
// counts time; the page does the fetching, which is not throttled.
let handle: ReturnType<typeof setInterval> | null = null;

self.onmessage = (
  event: MessageEvent<{ type: "start" | "stop"; ms?: number }>,
) => {
  if (handle !== null) clearInterval(handle);
  handle = null;
  if (event.data.type === "start" && event.data.ms) {
    handle = setInterval(() => self.postMessage("tick"), event.data.ms);
  }
};
