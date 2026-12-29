import { describe, it, expect, vi } from "vitest";

const fromMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => Promise.resolve({ from: fromMock }),
}));

import {
  createOrUpdatePrintLocation,
  resolveActiveLocation,
  listActiveLocations,
  resolveLocationAlias,
  saveLocationAlias,
} from "./print-locations";

describe("createOrUpdatePrintLocation", () => {
  it("upserts on (source_kit, source_ref) and returns the row id", async () => {
    const upsert = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi
          .fn()
          .mockResolvedValue({ data: { id: "loc-1" }, error: null }),
      }),
    });
    fromMock.mockReturnValue({ upsert });

    const result = await createOrUpdatePrintLocation({
      vendorId: "vendor-1",
      sourceKit: "qkit",
      sourceRef: "booth-1",
      label: "Kopitiam Cart",
      active: true,
    });

    expect(result).toEqual({ ok: true, id: "loc-1" });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        vendor_id: "vendor-1",
        source_kit: "qkit",
        source_ref: "booth-1",
        label: "Kopitiam Cart",
        active: true,
      }),
      expect.objectContaining({ onConflict: "source_kit,source_ref" }),
    );
  });

  it("returns a 500 result on an unexpected database error", async () => {
    const upsert = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: null,
          error: { message: "boom", code: "500" },
        }),
      }),
    });
    fromMock.mockReturnValue({ upsert });

    const result = await createOrUpdatePrintLocation({
      vendorId: "vendor-1",
      sourceKit: "qkit",
      sourceRef: "booth-1",
      label: "Kopitiam Cart",
      active: true,
    });

    expect(result.ok).toBe(false);
  });
});

describe("resolveActiveLocation", () => {
  it("returns the location when an active match exists, scoping by exact filter args", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: "loc-1", vendor_id: "vendor-1" },
      error: null,
    });
    const eqActiveMock = vi.fn().mockReturnValue({ maybeSingle });
    const eqRefMock = vi.fn().mockReturnValue({ eq: eqActiveMock });
    const eqKitMock = vi.fn().mockReturnValue({ eq: eqRefMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqKitMock });
    fromMock.mockReturnValue({ select: selectMock });

    const result = await resolveActiveLocation("qkit", "booth-1");

    expect(selectMock).toHaveBeenCalledWith("id, vendor_id");
    expect(eqKitMock).toHaveBeenCalledWith("source_kit", "qkit");
    expect(eqRefMock).toHaveBeenCalledWith("source_ref", "booth-1");
    expect(eqActiveMock).toHaveBeenCalledWith("active", true);
    expect(result).toEqual({ id: "loc-1", vendorId: "vendor-1" });
  });

  it("returns null when no active location matches", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const eqActiveMock = vi.fn().mockReturnValue({ maybeSingle });
    const eqRefMock = vi.fn().mockReturnValue({ eq: eqActiveMock });
    const eqKitMock = vi.fn().mockReturnValue({ eq: eqRefMock });
    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({ eq: eqKitMock }),
    });

    const result = await resolveActiveLocation("qkit", "unknown-ref");
    expect(result).toBeNull();
  });

  it("logs and returns null on a query error", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const maybeSingle = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "connection reset" },
    });
    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnThis(),
        maybeSingle,
      }),
    });

    const result = await resolveActiveLocation("qkit", "booth-1");

    expect(result).toBeNull();
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "resolveActiveLocation failed",
      "connection reset",
    );
    consoleErrorSpy.mockRestore();
  });
});

describe("listActiveLocations", () => {
  it("returns active locations for a vendor, scoping by exact filter args", async () => {
    const orderMock = vi.fn().mockResolvedValue({
      data: [{ id: "loc-1", label: "Kopitiam Cart", source_ref: "booth-1" }],
      error: null,
    });
    const neqKitMock = vi.fn().mockReturnValue({ order: orderMock });
    const eqActiveMock = vi.fn().mockReturnValue({ neq: neqKitMock });
    const eqVendorMock = vi.fn().mockReturnValue({ eq: eqActiveMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqVendorMock });
    fromMock.mockReturnValue({ select: selectMock });

    const result = await listActiveLocations("vendor-1");

    expect(selectMock).toHaveBeenCalledWith("id, label, source_ref");
    expect(eqVendorMock).toHaveBeenCalledWith("vendor_id", "vendor-1");
    expect(eqActiveMock).toHaveBeenCalledWith("active", true);
    expect(neqKitMock).toHaveBeenCalledWith("source_kit", "printkit-bench");
    expect(orderMock).toHaveBeenCalledWith("created_at", { ascending: true });
    expect(result).toEqual([
      { id: "loc-1", label: "Kopitiam Cart", source_ref: "booth-1" },
    ]);
  });

  it("returns an empty array on a query error rather than throwing", async () => {
    const orderMock = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "boom" } });
    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            neq: vi.fn().mockReturnValue({ order: orderMock }),
          }),
        }),
      }),
    });

    const result = await listActiveLocations("vendor-1");
    expect(result).toEqual([]);
  });
});

function eqChain(result: unknown, depth: number) {
  const maybeSingle = vi.fn().mockResolvedValue(result);
  let node: unknown = { maybeSingle };
  for (let i = 0; i < depth; i++) {
    const inner = node;
    node = { eq: vi.fn().mockReturnValue(inner) };
  }
  return node;
}

describe("resolveLocationAlias", () => {
  it("returns the aliased location when it is still active", async () => {
    fromMock
      .mockReturnValueOnce({
        select: () =>
          eqChain({ data: { location_id: "loc-1" }, error: null }, 3),
      })
      .mockReturnValueOnce({
        select: () => eqChain({ data: { id: "loc-1" }, error: null }, 3),
      });
    expect(await resolveLocationAlias("vendor-1", "qkit", "booth-9")).toBe(
      "loc-1",
    );
  });

  it("returns null when no alias exists", async () => {
    fromMock.mockReturnValueOnce({
      select: () => eqChain({ data: null, error: null }, 3),
    });
    expect(
      await resolveLocationAlias("vendor-1", "qkit", "booth-9"),
    ).toBeNull();
  });

  it("returns null when the aliased location is inactive or gone", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    fromMock
      .mockReturnValueOnce({
        select: () =>
          eqChain(
            { data: { location_id: "loc-1" }, error: { message: "x" } },
            3,
          ),
      })
      .mockReturnValueOnce({
        select: () => eqChain({ data: null, error: null }, 3),
      });
    expect(
      await resolveLocationAlias("vendor-1", "qkit", "booth-9"),
    ).toBeNull();
  });
});

describe("saveLocationAlias", () => {
  it("upserts on the vendor, kit and external ref", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    fromMock.mockReturnValue({ upsert });
    const ok = await saveLocationAlias({
      vendorId: "vendor-1",
      sourceKit: "qkit",
      externalRef: "booth-9",
      locationId: "loc-1",
    });
    expect(ok).toBe(true);
    expect(upsert).toHaveBeenCalledWith(
      {
        vendor_id: "vendor-1",
        source_kit: "qkit",
        external_ref: "booth-9",
        location_id: "loc-1",
      },
      { onConflict: "vendor_id,source_kit,external_ref" },
    );
  });

  it("reports failure without throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    fromMock.mockReturnValue({
      upsert: vi.fn().mockResolvedValue({ error: { message: "boom" } }),
    });
    expect(
      await saveLocationAlias({
        vendorId: "v",
        sourceKit: "qkit",
        externalRef: "r",
        locationId: "l",
      }),
    ).toBe(false);
  });
});

describe("booth lookups with throwOnError", () => {
  const answer = (error: { message: string } | null, data: unknown = null) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: () => Promise.resolve({ data, error }),
    };
    return chain;
  };
  const boom = { message: "connection reset" };
  const throwing = { throwOnError: true };

  it("throws instead of reading an error as no booth", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    fromMock.mockReturnValueOnce(answer(boom));
    await expect(
      resolveActiveLocation("qkit", "booth-1", throwing),
    ).rejects.toThrow("connection reset");

    fromMock.mockReturnValueOnce(answer(boom));
    await expect(
      resolveLocationAlias("vendor-1", "qkit", "booth-9", throwing),
    ).rejects.toThrow("connection reset");

    fromMock
      .mockReturnValueOnce(answer(null, { location_id: "loc-1" }))
      .mockReturnValueOnce(answer(boom));
    await expect(
      resolveLocationAlias("vendor-1", "qkit", "booth-9", throwing),
    ).rejects.toThrow("connection reset");
    vi.restoreAllMocks();
  });
});
