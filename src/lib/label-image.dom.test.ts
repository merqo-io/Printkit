// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchLabelCanvas,
  fetchSampleLabelCanvas,
  pngToCanvas,
  type LabelError,
} from "./label-image";
const close = vi.fn();
const drawImage = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn().mockResolvedValue({ width: 320, height: 240, close }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("draws at decoded dimensions and releases the bitmap", async () => {
  const canvas = await pngToCanvas(new Blob());
  expect([canvas.width, canvas.height]).toEqual([320, 240]);
  expect(drawImage).toHaveBeenCalledWith(
    expect.objectContaining({ width: 320 }),
    0,
    0,
  );
  expect(close).toHaveBeenCalledOnce();
});
it("releases decoded memory when the canvas context is unavailable", async () => {
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
  await expect(pngToCanvas(new Blob())).rejects.toThrow(
    "Canvas 2D context unavailable",
  );
  expect(close).toHaveBeenCalledOnce();
});
it("releases decoded memory if drawing fails", async () => {
  drawImage.mockImplementationOnce(() => {
    throw new Error("draw failed");
  });
  await expect(pngToCanvas(new Blob())).rejects.toThrow("draw failed");
  expect(close).toHaveBeenCalledOnce();
});
it("downloads order labels without caching", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue({ ok: true, blob: async () => new Blob() });
  vi.stubGlobal("fetch", fetchMock);
  await fetchLabelCanvas("job-id");
  expect(fetchMock).toHaveBeenCalledWith("/api/bridge/jobs/job-id/label", {
    cache: "no-store",
    signal: expect.any(AbortSignal),
  });
});
it("encodes sample locations and reports failed downloads", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
  vi.stubGlobal("fetch", fetchMock);
  await expect(fetchSampleLabelCanvas("a&b")).rejects.toThrow(
    "Label download failed (404)",
  );
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/bridge/sample-label?location=a%26b",
    { cache: "no-store", signal: expect.any(AbortSignal) },
  );
  expect(createImageBitmap).not.toHaveBeenCalled();
});

describe("label download retries", () => {
  const png = { ok: true, blob: async () => new Blob() };
  const status = (code: number) => ({ ok: false, status: code });
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function outcome() {
    const settled = fetchLabelCanvas("job-id").then(
      () => "drawn" as const,
      (err: unknown) => err as LabelError,
    );
    await vi.runAllTimersAsync();
    return settled;
  }

  it.each([
    ["a network error", () => Promise.reject(new TypeError("offline"))],
    [
      "a timeout",
      () => Promise.reject(new DOMException("slow", "TimeoutError")),
    ],
    ["a server error", () => Promise.resolve(status(503))],
    [
      "a body that stalls",
      () =>
        Promise.resolve({
          ok: true,
          blob: () => Promise.reject(new DOMException("slow", "TimeoutError")),
        }),
    ],
  ])("asks again after %s", async (_name, first) => {
    fetchMock.mockImplementationOnce(first).mockResolvedValue(png);
    expect(await outcome()).toBe("drawn");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives every attempt its own 15 second limit", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockResolvedValueOnce(status(500)).mockResolvedValue(png);
    await outcome();
    expect(timeout.mock.calls).toEqual([[15_000], [15_000]]);
  });

  it("gives up as a download failure after three server errors", async () => {
    fetchMock.mockResolvedValue(status(500));
    expect(await outcome()).toMatchObject({ kind: "download" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([
    [422, "draw"],
    [401, "download"],
    [404, "download"],
    [429, "download"],
  ])("does not ask again after a %i", async (code, kind) => {
    fetchMock.mockResolvedValue(status(code));
    expect(await outcome()).toMatchObject({ kind });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("calls an image that cannot be decoded a drawing failure", async () => {
    fetchMock.mockResolvedValue(png);
    vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error("bad png"));
    expect(await outcome()).toMatchObject({ kind: "draw" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
