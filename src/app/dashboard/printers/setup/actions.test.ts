import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: () => Promise.resolve({ user: { id: "vendor-1" } }),
}));

const getPrinterByLocationMock = vi.fn();
const createPrinterMock = vi.fn();
vi.mock("@/lib/printers", () => ({
  getPrinterByLocation: (...args: unknown[]) =>
    getPrinterByLocationMock(...args),
  createPrinter: (...args: unknown[]) => createPrinterMock(...args),
  printerState: (lastSeen: string | null) => (lastSeen ? "online" : "offline"),
}));

const mintDeviceCredentialMock = vi.fn();
vi.mock("@/lib/device-credentials", () => ({
  mintDeviceCredential: (...args: unknown[]) =>
    mintDeviceCredentialMock(...args),
}));

const createPairingCodeMock = vi.fn();
vi.mock("@/lib/bridge-pairing", () => ({
  createPairingCode: (...args: unknown[]) => createPairingCodeMock(...args),
  formatPairingCode: (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`,
}));

const registerPrinterMock = vi.fn();
const queryPrinterMock = vi.fn();
const unregisterPrinterMock = vi.fn();
vi.mock("@/lib/connectors/vendor-cloud/drivers", () => ({
  getVendorCloudDriver: (id: string) =>
    id === "feie"
      ? {
          registerPrinter: registerPrinterMock,
          queryPrinter: queryPrinterMock,
          unregisterPrinter: unregisterPrinterMock,
        }
      : null,
}));

let siteUrl: string | null = "https://printkit.test";
vi.mock("@/lib/site-url", () => ({ publicSiteUrl: () => siteUrl }));

let ownsLocation = true;
let updateError: { message: string } | null = null;
const updateMock = vi.fn();
const deleteRowMock = vi.fn();
const holderQueryMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({
      from: (table: string) => {
        if (table === "printers") {
          return {
            select: () => ({
              eq: (column: string, value: string) => ({
                limit: () => holderQueryMock(column, value),
              }),
            }),
            delete: () => ({
              eq: (_: string, id: string) => ({
                eq: (__: string, vendorId: string) => ({
                  is: (column: string, value: null) => {
                    deleteRowMock(id, vendorId, column, value);
                    return Promise.resolve({ error: null });
                  },
                }),
              }),
            }),
            update: (values: unknown) => {
              updateMock(values);
              return {
                eq: () => Promise.resolve({ error: updateError }),
              };
            },
          };
        }
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: () =>
            Promise.resolve({
              data: ownsLocation
                ? { id: "22222222-2222-4222-8222-222222222222" }
                : null,
            }),
        };
        return query;
      },
    }),
}));

import {
  createPrinterUrl,
  registerBrandCloudPrinter,
  createBridgePairingCode,
  readPrinterState,
} from "./actions";

const starPrinter = {
  id: "printer-1",
  catalog_id: "star-mc-label2",
  display_name: "Star mC-Label2",
  last_seen_at: null,
};

beforeEach(() => {
  ownsLocation = true;
  siteUrl = "https://printkit.test";
  updateError = null;
  getPrinterByLocationMock.mockReset().mockResolvedValue(null);
  createPrinterMock.mockReset().mockResolvedValue(starPrinter);
  mintDeviceCredentialMock.mockReset().mockResolvedValue("device-token");
  createPairingCodeMock.mockReset().mockResolvedValue("ABCD2345");
  registerPrinterMock.mockReset();
  queryPrinterMock.mockReset().mockResolvedValue("online");
  updateMock.mockReset();
  deleteRowMock.mockReset();
  unregisterPrinterMock.mockReset();
  holderQueryMock.mockReset().mockResolvedValue({ data: [], error: null });
});

describe("createPrinterUrl", () => {
  it("creates the printer and returns its absolute address", async () => {
    const result = await createPrinterUrl(
      "22222222-2222-4222-8222-222222222222",
      "star-mc-label2",
    );

    expect(createPrinterMock).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      locationId: "22222222-2222-4222-8222-222222222222",
      catalogId: "star-mc-label2",
    });
    expect(mintDeviceCredentialMock).toHaveBeenCalledWith(
      "printer-1",
      "cloudprnt_url_token",
    );
    expect(result).toEqual({
      ok: true,
      url: "https://printkit.test/api/cloudprnt/device-token",
    });
  });

  it("unbinds the old hardware so a replacement printer can connect", async () => {
    getPrinterByLocationMock.mockResolvedValue(starPrinter);

    await createPrinterUrl(
      "22222222-2222-4222-8222-222222222222",
      "star-mc-label2",
    );

    expect(updateMock).toHaveBeenCalledWith({
      device_ref: null,
      last_seen_at: null,
    });
  });

  it("reuses the booth's printer when it is the same model", async () => {
    getPrinterByLocationMock.mockResolvedValue(starPrinter);

    await createPrinterUrl(
      "22222222-2222-4222-8222-222222222222",
      "star-mc-label2",
    );

    expect(createPrinterMock).not.toHaveBeenCalled();
  });

  it("refuses another vendor's booth", async () => {
    ownsLocation = false;

    const result = await createPrinterUrl(
      "33333333-3333-4333-8333-333333333333",
      "star-mc-label2",
    );

    expect(result.ok).toBe(false);
    expect(mintDeviceCredentialMock).not.toHaveBeenCalled();
  });

  it("refuses a booth that already has a different printer", async () => {
    getPrinterByLocationMock.mockResolvedValue({
      ...starPrinter,
      catalog_id: "feie-fp-n20h",
    });

    const result = await createPrinterUrl(
      "22222222-2222-4222-8222-222222222222",
      "star-mc-label2",
    );

    expect(result).toEqual({
      ok: false,
      error:
        "That booth already has a different printer. Open Printers and press Change printer.",
    });
  });

  it("mints nothing when PrintKit does not know its own address", async () => {
    siteUrl = null;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await createPrinterUrl(
      "22222222-2222-4222-8222-222222222222",
      "star-mc-label2",
    );

    expect(result.ok).toBe(false);
    expect(mintDeviceCredentialMock).not.toHaveBeenCalled();
  });

  it("fails when the credential cannot be minted", async () => {
    mintDeviceCredentialMock.mockResolvedValue(null);

    expect(
      (
        await createPrinterUrl(
          "22222222-2222-4222-8222-222222222222",
          "star-mc-label2",
        )
      ).ok,
    ).toBe(false);
  });
});

describe("registerBrandCloudPrinter", () => {
  const feiePrinter = {
    ...starPrinter,
    catalog_id: "feie-fp-n20h",
    display_name: "Feie FP-N20H",
  };

  beforeEach(() => {
    createPrinterMock.mockResolvedValue(feiePrinter);
  });

  it("registers with the maker, saves the SN and reports the state", async () => {
    registerPrinterMock.mockResolvedValue({ ok: true, deviceRef: "SN1" });

    const result = await registerBrandCloudPrinter(
      "22222222-2222-4222-8222-222222222222",
      "feie-fp-n20h",
      { sn: "SN1", key: "KEY1" },
    );

    expect(registerPrinterMock).toHaveBeenCalledWith({
      sn: "SN1",
      key: "KEY1",
      name: "Feie FP-N20H",
    });
    expect(updateMock).toHaveBeenCalledWith({ device_ref: "SN1" });
    expect(result).toEqual({ ok: true, state: "online" });
  });

  const register = (key = "KEY1") =>
    registerBrandCloudPrinter(
      "22222222-2222-4222-8222-222222222222",
      "feie-fp-n20h",
      { sn: "SN1", key: key },
    );
  const REFUSED =
    "Feie did not accept that serial number and key. Check both on the sticker, then try again.";

  it("reports a refusal, never logs the key and removes the row it made", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    registerPrinterMock.mockResolvedValue({
      ok: false,
      error: "The printer's service refused it: SN1#SECRET9 (no)",
      rejected: true,
    });

    expect(await register("SECRET9")).toEqual({ ok: false, error: REFUSED });
    expect(JSON.stringify(logged.mock.calls)).not.toContain("SECRET9");
    expect(deleteRowMock).toHaveBeenCalledWith(
      "printer-1",
      "vendor-1",
      "device_ref",
      null,
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it.each([
    "Feie is not configured.",
    "Could not reach the printer's service.",
    "sig error",
  ])("does not blame the key for a failed call: %s", async (error) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    registerPrinterMock.mockResolvedValue({ ok: false, error });

    expect(await register()).toEqual({
      ok: false,
      error: "Could not reach Feie. Try again in a moment.",
    });
    expect(deleteRowMock).toHaveBeenCalledWith(
      "printer-1",
      "vendor-1",
      "device_ref",
      null,
    );
  });

  it("keeps a row that was there before the refusal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getPrinterByLocationMock.mockResolvedValue(feiePrinter);
    registerPrinterMock.mockResolvedValue({ ok: false, error: "no" });

    await register();

    expect(deleteRowMock).not.toHaveBeenCalled();
  });

  it("refuses a model with no brand-cloud driver", async () => {
    const result = await registerBrandCloudPrinter(
      "22222222-2222-4222-8222-222222222222",
      "star-mc-label2",
      { sn: "SN1", key: "KEY1" },
    );

    expect(result).toEqual({
      ok: false,
      error: "That printer is not supported yet. Choose another model.",
    });
  });

  it("refuses another vendor's booth", async () => {
    ownsLocation = false;

    const result = await registerBrandCloudPrinter(
      "33333333-3333-4333-8333-333333333333",
      "feie-fp-n20h",
      { sn: "SN1", key: "KEY1" },
    );

    expect(result.ok).toBe(false);
    expect(registerPrinterMock).not.toHaveBeenCalled();
  });

  it("refuses a booth that already has a different printer", async () => {
    getPrinterByLocationMock.mockResolvedValue(starPrinter);

    const result = await registerBrandCloudPrinter(
      "22222222-2222-4222-8222-222222222222",
      "feie-fp-n20h",
      { sn: "SN1", key: "KEY1" },
    );

    expect(result.ok).toBe(false);
    expect(registerPrinterMock).not.toHaveBeenCalled();
  });

  it.each([
    ["no row holds the serial", { data: [], error: null }, [["SN1"]]],
    [
      "another row holds the serial",
      { data: [{ id: "printer-2" }], error: null },
      [],
    ],
    ["the lookup fails", { data: null, error: { message: "boom" } }, []],
  ])(
    "after a failed save, unregisters only when safe: %s",
    async (_, holders, unregistered) => {
      registerPrinterMock.mockResolvedValue({ ok: true, deviceRef: "SN1" });
      holderQueryMock.mockResolvedValue(holders);
      updateError = { message: "boom" };
      vi.spyOn(console, "error").mockImplementation(() => undefined);

      expect(await register()).toEqual({
        ok: false,
        error: "Could not finish setup. Check the printer and try again.",
      });
      expect(holderQueryMock).toHaveBeenCalledWith("device_ref", "SN1");
      expect(unregisterPrinterMock.mock.calls).toEqual(unregistered);
      expect(deleteRowMock).toHaveBeenCalledWith(
        "printer-1",
        "vendor-1",
        "device_ref",
        null,
      );
    },
  );

  it("keeps an existing row after a failed save", async () => {
    getPrinterByLocationMock.mockResolvedValue(feiePrinter);
    registerPrinterMock.mockResolvedValue({ ok: true, deviceRef: "SN1" });
    updateError = { message: "boom" };
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await register();

    expect(deleteRowMock).not.toHaveBeenCalled();
  });
});

describe("createBridgePairingCode", () => {
  beforeEach(() => {
    createPrinterMock.mockResolvedValue({
      ...starPrinter,
      catalog_id: "niimbot-b1",
    });
  });

  it("returns a formatted single-use code", async () => {
    expect(
      await createBridgePairingCode("22222222-2222-4222-8222-222222222222"),
    ).toEqual({
      ok: true,
      code: "ABCD-2345",
    });
  });

  it("refuses another vendor's booth", async () => {
    ownsLocation = false;

    expect(
      (await createBridgePairingCode("33333333-3333-4333-8333-333333333333"))
        .ok,
    ).toBe(false);
    expect(createPairingCodeMock).not.toHaveBeenCalled();
  });

  it("refuses a booth that already has a different printer", async () => {
    getPrinterByLocationMock.mockResolvedValue(starPrinter);

    expect(
      (await createBridgePairingCode("22222222-2222-4222-8222-222222222222"))
        .ok,
    ).toBe(false);
  });

  it("fails when no code could be created", async () => {
    createPairingCodeMock.mockResolvedValue(null);

    expect(
      await createBridgePairingCode("22222222-2222-4222-8222-222222222222"),
    ).toEqual({
      ok: false,
      error: "Could not create a pairing code. Try again in a moment.",
    });
  });
});

describe("readPrinterState", () => {
  it("reports the booth's printer state", async () => {
    getPrinterByLocationMock.mockResolvedValue({
      ...starPrinter,
      last_seen_at: "2026-09-22T00:00:00.000Z",
    });

    expect(await readPrinterState("22222222-2222-4222-8222-222222222222")).toBe(
      "online",
    );
  });

  it("reports not set up for a booth with no printer", async () => {
    expect(await readPrinterState("22222222-2222-4222-8222-222222222222")).toBe(
      "not_set_up",
    );
  });

  it("reveals nothing about another vendor's booth", async () => {
    ownsLocation = false;
    getPrinterByLocationMock.mockResolvedValue(starPrinter);

    expect(await readPrinterState("33333333-3333-4333-8333-333333333333")).toBe(
      "not_set_up",
    );
  });
});

it("refuses URL credentials for a bridge or brand-cloud model", async () => {
  for (const model of ["niimbot-b1", "feie-fp-n20h"]) {
    expect(
      (await createPrinterUrl("22222222-2222-4222-8222-222222222222", model))
        .ok,
    ).toBe(false);
  }
  expect(mintDeviceCredentialMock).not.toHaveBeenCalled();
});

it.each(["production", "preview"])(
  "rejects a dev-only model on %s",
  async (env) => {
    vi.stubEnv("VERCEL_ENV", env);
    try {
      const booth = "22222222-2222-4222-8222-222222222222";
      expect((await createPrinterUrl(booth, "virtual")).ok).toBe(false);
      expect(createPrinterMock).not.toHaveBeenCalled();
      expect(mintDeviceCredentialMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  },
);

describe("production hardware gate", () => {
  const booth = "22222222-2222-4222-8222-222222222222";

  it("refuses an untested model in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    try {
      expect((await createPrinterUrl(booth, "star-mc-label2")).ok).toBe(false);
      expect(createPrinterMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("accepts a tested model in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    try {
      expect((await createBridgePairingCode(booth)).ok).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("accepts an untested model on preview", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    try {
      expect((await createPrinterUrl(booth, "star-mc-label2")).ok).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("malformed input", () => {
  it("refuses a booth id that is not a UUID without looking up the booth", async () => {
    const result = await createPrinterUrl("not-a-uuid", "star-mc-label2");

    expect(result).toEqual({
      ok: false,
      error: "Check the details and try again.",
    });
    expect(createPrinterMock).not.toHaveBeenCalled();
  });

  it("refuses an oversized serial number", async () => {
    const result = await registerBrandCloudPrinter(
      "22222222-2222-4222-8222-222222222222",
      "feie-fp-n20h",
      { sn: "x".repeat(65), key: "key" },
    );

    expect(result.ok).toBe(false);
    expect(createPrinterMock).not.toHaveBeenCalled();
  });
});
