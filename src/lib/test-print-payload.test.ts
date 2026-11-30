import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({}),
}));

import {
  renderSnapshotLabel,
  STICKER_SNAPSHOT_KEY,
} from "./render-sticker-label";
import { defaultStickerTemplate } from "./sticker-template";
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

const fallback = { customer_name: "Printer A", order_number: "TEST" };

describe("buildTestPrintPayload", () => {
  it("freezes the saved design onto a sample order, scoped to the vendor", async () => {
    const { service, reads } = fakeService(
      { data: { design: defaultStickerTemplate }, error: null },
      { data: { label: "Kopitiam Cart" }, error: null },
    );
    const payload = await buildTestPrintPayload(
      service,
      "v1",
      "l1",
      "Printer A",
    );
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
    const payload = await buildTestPrintPayload(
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

  it("falls back to the default label with no saved design", async () => {
    const { service } = fakeService(
      { data: null, error: null },
      { data: null, error: null },
    );
    expect(
      await buildTestPrintPayload(service, "v1", "l1", "Printer A"),
    ).toEqual(fallback);
  });

  it("falls back when the design cannot be read or no longer validates", async () => {
    const failed = fakeService(
      { data: null, error: { message: "boom" } },
      { data: null, error: null },
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await buildTestPrintPayload(failed.service, "v1", "l1", "Printer A"),
    ).toEqual(fallback);
    spy.mockRestore();
    const invalid = fakeService(
      { data: { design: { version: 9 } }, error: null },
      { data: null, error: null },
    );
    expect(
      await buildTestPrintPayload(invalid.service, "v1", "l1", ""),
    ).toEqual({ customer_name: "Test print", order_number: "TEST" });
  });
});
