import { describe, it, expect, vi, beforeEach } from "vitest";

const getUserMock = vi.fn();
const selectMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () =>
    Promise.resolve({
      auth: { getUser: getUserMock },
      from: () => ({ select: selectMock }),
    }),
}));

const getPrinterByLocationMock = vi.fn();
vi.mock("@/lib/printers", () => ({
  getPrinterByLocation: (...args: unknown[]) =>
    getPrinterByLocationMock(...args),
}));

const rasterizeLayoutMock = vi.fn();
vi.mock("@/lib/label-raster", () => ({
  rasterizeLayout: (...args: unknown[]) => rasterizeLayoutMock(...args),
}));

const updatePrintJobStatusMock = vi.fn().mockResolvedValue({ ok: true });
vi.mock("@/lib/print-jobs", () => ({
  updatePrintJobStatus: (...args: unknown[]) =>
    updatePrintJobStatusMock(...args),
}));

import { GET } from "./route";
import { receiptJobPayload } from "@/lib/receipt-job";

const context = {
  params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }),
};
const request = new Request(
  "https://printkit.test/api/bridge/jobs/11111111-1111-4111-8111-111111111111/label",
);

const printer = {
  id: "printer-1",
  catalog_id: "niimbot-b1",
  label_width_mm: 50,
  label_height_mm: 30,
};

function jobReturns(job: unknown, error: unknown = null) {
  selectMock.mockReturnValue({
    eq: () => ({ maybeSingle: () => Promise.resolve({ data: job, error }) }),
  });
}

beforeEach(() => {
  getUserMock.mockReset().mockResolvedValue({ data: { user: { id: "v1" } } });
  selectMock.mockReset();
  updatePrintJobStatusMock.mockClear();
  getPrinterByLocationMock.mockReset().mockResolvedValue(printer);
  rasterizeLayoutMock.mockReset().mockResolvedValue(Buffer.from([1, 2, 3]));
  jobReturns({
    id: "11111111-1111-4111-8111-111111111111",
    payload: {},
    location_id: "22222222-2222-4222-8222-222222222222",
    status: "sent",
  });
});

describe("GET /api/bridge/jobs/[id]/label", () => {
  it("404s a job id that is not a UUID without reading the database", async () => {
    const response = await GET(request, {
      params: Promise.resolve({ id: "not-a-uuid" }),
    });

    expect(response.status).toBe(404);
    expect(selectMock).not.toHaveBeenCalled();
  });

  it("rejects a signed-out caller", async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });
    expect((await GET(request, context)).status).toBe(401);
  });

  it("returns the rendered PNG", async () => {
    const res = await GET(request, context);

    expect(res.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  it("fails a receipt job rather than drawing it on label media", async () => {
    jobReturns({
      id: "11111111-1111-4111-8111-111111111111",
      payload: receiptJobPayload(
        {
          _printkit_receipt: "v1",
          order_number: "A1",
          items: [{ name: "Rice", qty: 1 }],
        },
        "customer",
      ),
      location_id: "22222222-2222-4222-8222-222222222222",
      status: "sent",
    });

    const res = await GET(request, context);

    expect(res.status).toBe(422);
    expect(updatePrintJobStatusMock).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      "failed",
      "driver_error",
      { expectedStatus: "sent" },
    );
  });

  it("renders at the printer's own label size", async () => {
    await GET(request, context);

    const [layout] = rasterizeLayoutMock.mock.calls[0];
    expect(layout).toMatchObject({ widthMm: 50, heightMm: 30 });
  });

  it("hides another vendor's job behind a 404", async () => {
    jobReturns(null);
    expect((await GET(request, context)).status).toBe(404);
  });

  it("404s a job that has no booth yet", async () => {
    jobReturns({
      id: "11111111-1111-4111-8111-111111111111",
      payload: {},
      location_id: null,
    });
    expect((await GET(request, context)).status).toBe(404);
  });

  it("fails the job when the booth has no printer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getPrinterByLocationMock.mockResolvedValue(null);
    const res = await GET(request, context);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: "This booth has no printer set up",
    });
    expect(updatePrintJobStatusMock).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      "failed",
      "driver_error",
      { expectedStatus: "sent" },
    );
  });

  it("fails the job on an unexpected render error without throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rasterizeLayoutMock.mockRejectedValue(new Error("sharp exploded"));
    const res = await GET(request, context);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "Could not draw the label" });
    expect(updatePrintJobStatusMock).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      "failed",
      "driver_error",
      { expectedStatus: "sent" },
    );
  });

  it("answers 503 on a read error, without leaking it, so it is retried", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    jobReturns(null, { message: "boom" });
    const res = await GET(request, context);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Try again" });
  });

  it.each(["queued", "printed", "failed"])(
    "neither draws nor writes a %s job",
    async (status) => {
      jobReturns({
        id: "11111111-1111-4111-8111-111111111111",
        payload: {},
        location_id: "22222222-2222-4222-8222-222222222222",
        status,
      });
      expect((await GET(request, context)).status).toBe(422);
      expect(rasterizeLayoutMock).not.toHaveBeenCalled();
      expect(updatePrintJobStatusMock).not.toHaveBeenCalled();
    },
  );
});
