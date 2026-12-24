import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({}),
}));

const mocks = vi.hoisted(() => ({
  download: undefined as undefined | ((path: string) => Promise<Uint8Array>),
}));
// The renderer reads logos from storage; tests feed it bytes instead.
vi.mock("@/lib/sticker-logos", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sticker-logos")>();
  return {
    ...actual,
    loadStickerLogos: (...args: Parameters<typeof actual.loadStickerLogos>) =>
      actual.loadStickerLogos(
        args[0],
        args[1],
        args[2] ?? mocks.download,
        args[3],
      ),
  };
});

import { createCanvas } from "@napi-rs/canvas";
import { loadStickerLogos } from "./sticker-logos";
import {
  renderSnapshotLabel,
  STICKER_SNAPSHOT_KEY,
} from "./render-sticker-label";
import {
  defaultStickerTemplate,
  type StickerTemplate,
} from "./sticker-template";
import { buildTestPrintPayload } from "./test-print-payload";

type Reply = { data: unknown; error: { message: string } | null };

function fakeService(design: Reply, location: Reply) {
  const reads: Array<[string, string, string]> = [];
  const service = {
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: (column: string, value: string) => {
          reads.push([table, column, value]);
          return chain;
        },
        maybeSingle: () =>
          Promise.resolve(table === "sticker_templates" ? design : location),
      };
      return chain;
    },
  };
  return { service: service as never, reads };
}

const fallback = {
  customer_name: "Printer A",
  order_number: "TEST",
  queue_position: 4,
};

describe("buildTestPrintPayload", () => {
  it("freezes the saved design onto a sample order, scoped to the vendor", async () => {
    const { service, reads } = fakeService(
      { data: { design: defaultStickerTemplate }, error: null },
      { data: { label: "Kopitiam Cart" }, error: null },
    );
    const { payload, designIgnored } = await buildTestPrintPayload(
      service,
      "v1",
      "l1",
      "Printer A",
    );
    expect(designIgnored).toBe(false);
    expect(payload).toMatchObject({
      order_number: "001",
      booth_name: "Kopitiam Cart",
      label_index: "1",
      label_total: "3",
      [STICKER_SNAPSHOT_KEY]: defaultStickerTemplate,
    });
    expect(reads).toContainEqual(["sticker_templates", "vendor_id", "v1"]);
    expect(reads).toContainEqual(["print_locations", "vendor_id", "v1"]);
  });

  it("is rendered from the design by the order renderer", async () => {
    const { service } = fakeService(
      { data: { design: defaultStickerTemplate }, error: null },
      { data: { label: "Kopitiam Cart" }, error: null },
    );
    const { payload } = await buildTestPrintPayload(
      service,
      "v1",
      "l1",
      "Printer A",
    );
    const png = await renderSnapshotLabel(payload, {
      dpi: 203,
      owner: { vendorId: "v1", locationId: "l1" },
    });
    expect(png?.subarray(1, 4).toString()).toBe("PNG");
  });

  it("keeps the raw saved JSON and renders a design with a logo without falling back", async () => {
    const vendorId = "11111111-1111-4111-8111-111111111111";
    const locationId = "22222222-2222-4222-8222-222222222222";
    const path = `${vendorId}/${locationId}/33333333-3333-4333-8333-333333333333.png`;
    const withLogo: StickerTemplate = {
      ...defaultStickerTemplate,
      elements: [
        ...defaultStickerTemplate.elements.slice(0, 1),
        {
          id: "44444444-4444-4444-8444-444444444444",
          kind: "logo",
          path,
          xMm: 28,
          yMm: 3,
          widthMm: 9,
          heightMm: 8,
        },
      ],
    };
    // An extra key the schema would strip proves the snapshot is not re-serialised.
    const saved = { ...withLogo, futureKey: true };
    const { service } = fakeService(
      { data: { design: saved }, error: null },
      { data: { label: "Cart" }, error: null },
    );
    const { payload } = await buildTestPrintPayload(
      service,
      vendorId,
      locationId,
      "Printer A",
    );
    expect(payload).toMatchObject({ [STICKER_SNAPSHOT_KEY]: saved });
    const canvas = createCanvas(8, 8);
    const logoPng = canvas.toBuffer("image/png");
    const download = vi.fn(async () => new Uint8Array(logoPng));
    const logos = await loadStickerLogos(
      withLogo,
      { vendorId, locationId },
      download,
    );
    expect(logos.size).toBe(1);
    mocks.download = download;
    const png = await renderSnapshotLabel(payload, {
      dpi: 203,
      owner: { vendorId, locationId },
    });
    expect(png?.subarray(1, 4).toString()).toBe("PNG");
    expect(download).toHaveBeenCalledWith(path);
  });

  it("falls back to the default label with no saved design", async () => {
    const { service } = fakeService(
      { data: null, error: null },
      { data: null, error: null },
    );
    expect(
      await buildTestPrintPayload(service, "v1", "l1", "Printer A"),
    ).toEqual({ payload: fallback, designIgnored: false });
  });

  it("falls back when the design cannot be read or no longer validates", async () => {
    const failed = fakeService(
      { data: null, error: { message: "boom" } },
      { data: null, error: null },
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await buildTestPrintPayload(failed.service, "v1", "l1", "Printer A"),
    ).toEqual({ payload: fallback, designIgnored: true });
    spy.mockRestore();
    const invalid = fakeService(
      { data: { design: { version: 9 } }, error: null },
      { data: null, error: null },
    );
    expect(
      await buildTestPrintPayload(invalid.service, "v1", "l1", ""),
    ).toEqual({
      payload: {
        customer_name: "Test print",
        order_number: "TEST",
        queue_position: 4,
      },
      designIgnored: true,
    });
  });

  it("logs a failed booth label read and still builds the payload", async () => {
    const { service } = fakeService(
      { data: { design: defaultStickerTemplate }, error: null },
      { data: null, error: { message: "label boom" } },
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { payload, designIgnored } = await buildTestPrintPayload(
      service,
      "v1",
      "l1",
      "Printer A",
    );
    expect(designIgnored).toBe(false);
    expect(payload).toMatchObject({ booth_name: "" });
    expect(spy).toHaveBeenCalledWith(
      "test print: booth label read failed",
      "label boom",
    );
    spy.mockRestore();
  });
});
