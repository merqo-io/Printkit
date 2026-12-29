/**
 * Turns a server-rendered label PNG into the canvas niimbluelib encodes.
 * Browser-only: it is the one place the bridge touches image decoding, now
 * that no device draws its own label.
 */
export async function pngToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(bitmap, 0, 0);

    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function fetchLabelCanvas(
  jobId: string,
): Promise<HTMLCanvasElement> {
  return download(`/api/bridge/jobs/${jobId}/label`);
}

/**
 * The test print: a sample label at this booth's own label size, so what a
 * vendor checks during setup matches what an order will print.
 */
export async function fetchSampleLabelCanvas(
  locationId: string,
  sample?: "b1-40x60",
): Promise<HTMLCanvasElement> {
  const suffix = sample ? "&sample=" + sample : "";
  return download(
    `/api/bridge/sample-label?location=${encodeURIComponent(locationId)}${suffix}`,
  );
}

// Three attempts and two waits stay far inside the two minutes after which
// PrintKit fails a job it has heard nothing about.
const ATTEMPT_TIMEOUT_MS = 15_000;
const RETRY_WAITS_MS = [500, 1500];

/** Which step lost a label before it reached the printer. */
export class LabelError extends Error {
  constructor(
    readonly kind: "download" | "draw",
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "LabelError";
  }
}

async function download(url: string): Promise<HTMLCanvasElement> {
  const blob = await fetchPng(url);
  try {
    return await pngToCanvas(blob);
  } catch (err) {
    throw new LabelError("draw", "Label could not be drawn", { cause: err });
  }
}

// A dropped connection or a server fault is worth asking again; a 4xx is an
// answer, and 422 means the server has already recorded the job as failed.
async function fetchPng(url: string): Promise<Blob> {
  for (let attempt = 0; ; attempt += 1) {
    let failure: unknown;
    try {
      const response = await fetch(url, {
        cache: "no-store",
        // Also aborts a body that stalls after the headers arrive.
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
      if (response.ok) return await response.blob();
      const message = `Label download failed (${response.status})`;
      if (response.status === 422) throw new LabelError("draw", message);
      failure = new LabelError("download", message);
      if (response.status < 500) throw failure;
    } catch (err) {
      if (err instanceof LabelError) throw err;
      failure = new LabelError("download", "Label download failed", {
        cause: err,
      });
    }
    if (attempt >= RETRY_WAITS_MS.length) throw failure;
    await new Promise((done) => setTimeout(done, RETRY_WAITS_MS[attempt]));
  }
}
