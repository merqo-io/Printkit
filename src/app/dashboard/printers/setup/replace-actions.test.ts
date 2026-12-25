import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const BOOTH = "22222222-2222-4222-8222-222222222222";
const OLD_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_ID = "55555555-5555-4555-8555-555555555555";

const m = vi.hoisted(() => ({
  byLocation: vi.fn(),
  create: vi.fn(),
  mint: vi.fn(),
  pair: vi.fn(),
  register: vi.fn(),
  query: vi.fn(),
  unregister: vi.fn(),
  revalidate: vi.fn(),
  siteUrl: vi.fn(),
  log: [] as string[],
}));

type Row = Record<string, unknown>;
const db: {
  printers: Row[];
  audit: Row[];
  readError: boolean;
  deleteError: boolean;
  updateError: boolean;
  holderError: boolean;
} = {
  printers: [],
  audit: [],
  readError: false,
  deleteError: false,
  updateError: false,
  holderError: false,
};

// Filters are applied for real, so a query that forgot the vendor would find
// (and delete) another vendor's row and fail the forged-id cases.
function printersQuery() {
  let op = "select";
  let values: Row = {};
  const filters: [string, unknown][] = [];
  const matches = (row: Row) => filters.every(([k, v]) => row[k] === v);
  const run = () => {
    if (op === "delete") {
      if (db.deleteError) return { data: null, error: { message: "boom" } };
      m.log.push("delete");
      const deleted = db.printers.filter(matches);
      db.printers = db.printers.filter((row) => !matches(row));
      return { data: deleted, error: null };
    }
    if (op === "update") {
      if (!db.updateError) {
        db.printers
          .filter(matches)
          .forEach((row) => Object.assign(row, values));
      }
      return {
        data: null,
        error: db.updateError ? { message: "boom" } : null,
      };
    }
    return { data: db.printers.filter(matches), error: null };
  };
  const q = {
    select: () => q,
    delete: () => ((op = "delete"), q),
    update: (next: Row) => ((op = "update"), (values = next), q),
    eq: (k: string, v: unknown) => (filters.push([k, v]), q),
    is: (k: string, v: unknown) => (filters.push([k, v]), q),
    limit: async () =>
      db.holderError ? { data: null, error: { message: "boom" } } : run(),
    maybeSingle: async () =>
      db.readError
        ? { data: null, error: { message: "boom" } }
        : {
            data: structuredClone(db.printers.find(matches) ?? null),
            error: null,
          },
    then: (resolve: (value: unknown) => unknown) => resolve(run()),
  };
  return q;
}

vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => ({ user: { id: "vendor-1" } }),
  getSignedInSession: async () => ({
    status: "ok",
    user: { id: "vendor-1" },
  }),
}));
vi.mock("@/lib/printers", () => ({
  getPrinterByLocation: m.byLocation,
  createPrinter: m.create,
  printerState: () => "offline",
  touchPrinterSeen: vi.fn(),
}));
vi.mock("@/lib/job-dispatch", () => ({
  claimJob: vi.fn(),
  sweepLocation: vi.fn(),
}));
vi.mock("@/lib/print-jobs", () => ({ updatePrintJobStatus: vi.fn() }));
vi.mock("@/lib/device-credentials", () => ({ mintDeviceCredential: m.mint }));
vi.mock("@/lib/bridge-pairing", () => ({
  createPairingCode: m.pair,
  formatPairingCode: (code: string) => code,
}));
vi.mock("@/lib/connectors/vendor-cloud/drivers", () => ({
  getVendorCloudDriver: (id: string) =>
    id === "feie"
      ? {
          registerPrinter: m.register,
          queryPrinter: m.query,
          unregisterPrinter: m.unregister,
        }
      : null,
}));
vi.mock("@/lib/site-url", () => ({ publicSiteUrl: m.siteUrl }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({
    from: (table: string) => {
      if (table === "printers") return printersQuery();
      if (table === "admin_audit") {
        return {
          insert: async (row: Row) => (db.audit.push(row), { error: null }),
        };
      }
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: { id: BOOTH }, error: null }),
      };
      return q;
    },
  }),
}));

import {
  createBridgePairingCode,
  createPrinterUrl,
  registerBrandCloudPrinter,
} from "./actions";
import { ensureBridgePrinter } from "../../bridge/actions";
import {
  DIFFERENT_PRINTER_ERROR,
  NOT_SAVED_ERROR,
  PRINTER_CHANGED_ERROR,
  REPLACE_FAILED_ERROR,
} from "@/lib/printer-replace-copy";

function old(over: Row = {}): Row {
  return {
    id: OLD_ID,
    vendor_id: "vendor-1",
    location_id: BOOTH,
    catalog_id: "feie-fp-n20h",
    connector: "vendor_cloud",
    driver: "feie",
    device_ref: "OLDSN",
    ...over,
  };
}

function hold(row: Row) {
  db.printers = [row];
  m.byLocation.mockImplementation(async () =>
    structuredClone(db.printers[0] ?? null),
  );
}

// Every path that can replace, each with a target model unlike the old one.
const PATHS = [
  ["address", (id?: string) => createPrinterUrl(BOOTH, "star-mc-label2", id)],
  [
    "Feie",
    (id?: string, sn = "NEWSN") =>
      registerBrandCloudPrinter(BOOTH, "feie-fp-n80wc", { sn, key: "KEY" }, id),
  ],
  ["pairing code", (id?: string) => createBridgePairingCode(BOOTH, id)],
  [
    "Bluetooth",
    async (id?: string) => {
      const result = await ensureBridgePrinter(BOOTH, {
        replacePrinterId: id,
      });
      return result.success
        ? { ok: true as const }
        : { ok: false as const, error: result.error, removed: result.removed };
    },
  ],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  m.log.length = 0;
  db.audit = [];
  db.readError = db.deleteError = db.updateError = db.holderError = false;
  hold(old());
  m.create.mockImplementation(async ({ catalogId }) => {
    m.log.push("create");
    return { id: "new-printer", catalog_id: catalogId, display_name: "New" };
  });
  m.mint.mockResolvedValue("token");
  m.pair.mockResolvedValue("CODE1234");
  m.register.mockImplementation(async ({ sn }) => {
    m.log.push("register");
    return { ok: true, deviceRef: sn };
  });
  m.unregister.mockImplementation(async (ref) => {
    m.log.push(`unregister ${ref}`);
  });
  m.query.mockResolvedValue("online");
  m.siteUrl.mockReturnValue("https://printkit.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

describe.each(PATHS)("replacing by %s", (_, run) => {
  it("takes the confirmed printer off, then makes the new one", async () => {
    expect(await run(OLD_ID)).toMatchObject({ ok: true });
    expect(m.log.indexOf("delete")).toBeLessThan(m.log.indexOf("create"));
    expect(m.log).toContain("unregister OLDSN");
    expect(db.audit).toMatchObject([
      { action: "printer_removed", target_id: OLD_ID },
    ]);
    expect(m.revalidate).toHaveBeenCalledWith("/dashboard/printers");
    expect(m.revalidate).toHaveBeenCalledWith("/dashboard");
  });

  it("refuses a different model without a confirmed id", async () => {
    expect(await run()).toMatchObject({
      ok: false,
      error: DIFFERENT_PRINTER_ERROR,
    });
    expect(db.printers).toHaveLength(1);
    expect(m.create).not.toHaveBeenCalled();
  });

  it.each([
    ["stale", () => hold(old({ id: OTHER_ID }))],
    ["another vendor's", () => hold(old({ vendor_id: "vendor-2" }))],
    ["already removed", () => (db.printers = [])],
  ])("deletes nothing for a %s id", async (__, arrange) => {
    arrange();
    const before = [...db.printers];
    expect(await run(OLD_ID)).toMatchObject({
      ok: false,
      error: PRINTER_CHANGED_ERROR,
    });
    expect(db.printers).toEqual(before);
    expect(m.create).not.toHaveBeenCalled();
    expect(m.unregister).not.toHaveBeenCalled();
  });

  it("keeps the old printer when the delete fails", async () => {
    db.deleteError = true;
    expect(await run(OLD_ID)).toMatchObject({
      ok: false,
      error: REPLACE_FAILED_ERROR,
    });
    expect(db.printers).toHaveLength(1);
    expect(m.create).not.toHaveBeenCalled();
    expect(m.log).not.toContain("unregister OLDSN");
  });

  it("says the old printer is gone when the new one is not saved", async () => {
    m.create.mockResolvedValue(null);
    expect(await run(OLD_ID)).toMatchObject({
      ok: false,
      error: NOT_SAVED_ERROR,
      removed: true,
    });
    // The retry needs no id: the booth has no printer now.
    m.create.mockResolvedValue({ id: "new-printer", display_name: "New" });
    expect(await run()).toMatchObject({ ok: true });
  });
});

describe("checks that run before anything is deleted", () => {
  it("needs PrintKit's own address for an address printer", async () => {
    m.siteUrl.mockReturnValue(null);
    await createPrinterUrl(BOOTH, "star-mc-label2", OLD_ID);
    expect(db.printers).toHaveLength(1);
  });

  it("refuses an untested model in production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    await createPrinterUrl(BOOTH, "star-mc-label2", OLD_ID);
    expect(db.printers).toHaveLength(1);
  });

  it("keeps the old printer when it cannot be read", async () => {
    db.readError = true;
    expect(await createBridgePairingCode(BOOTH, OLD_ID)).toMatchObject({
      error: REPLACE_FAILED_ERROR,
    });
    expect(
      (await ensureBridgePrinter(BOOTH, { replacePrinterId: OLD_ID })).success,
    ).toBe(false);
    expect(db.printers).toHaveLength(1);
  });

  it("rejects a printer id that is not one", async () => {
    for (const result of [
      await createPrinterUrl(BOOTH, "star-mc-label2", "nope"),
      await registerBrandCloudPrinter(
        BOOTH,
        "feie-fp-n80wc",
        { sn: "A", key: "B" },
        "nope",
      ),
      await createBridgePairingCode(BOOTH, "nope"),
    ]) {
      expect(result.ok).toBe(false);
    }
    expect(db.printers).toHaveLength(1);
  });
});

describe("a Feie replacement", () => {
  const add = (sn = "NEWSN") =>
    registerBrandCloudPrinter(
      BOOTH,
      "feie-fp-n80wc",
      { sn, key: "KEY" },
      OLD_ID,
    );

  it("registers with the maker before removing the old printer", async () => {
    await add();
    expect(m.log).toEqual(["register", "delete", "unregister OLDSN", "create"]);
  });

  it("leaves the old printer alone when the maker refuses", async () => {
    m.register.mockResolvedValue({ ok: false, error: "no", rejected: true });
    expect((await add()).ok).toBe(false);
    expect(db.printers).toHaveLength(1);
    expect(m.unregister).not.toHaveBeenCalled();
    expect(m.create).not.toHaveBeenCalled();
  });

  it("keeps a serial the old printer also used", async () => {
    await add("OLDSN");
    expect(m.unregister).not.toHaveBeenCalled();
  });

  it("releases the new serial when the old printer cannot be deleted", async () => {
    db.deleteError = true;
    await add();
    expect(m.unregister).toHaveBeenCalledExactlyOnceWith("NEWSN");
  });

  it("keeps a serial still in use when the old printer cannot be deleted", async () => {
    db.deleteError = true;
    await add("OLDSN");
    expect(m.unregister).not.toHaveBeenCalled();
  });

  it("releases the new serial when the new row is not saved", async () => {
    m.create.mockResolvedValue(null);
    await add();
    expect(m.unregister).toHaveBeenCalledWith("NEWSN");
  });

  it("reports the old printer gone when the serial cannot be saved", async () => {
    db.updateError = true;
    expect(await add()).toEqual({
      ok: false,
      error: NOT_SAVED_ERROR,
      removed: true,
    });
    expect(m.unregister).toHaveBeenCalledWith("NEWSN");
  });
});

describe("a new printer that cannot be finished after replacing", () => {
  it.each([
    ["address", () => m.mint.mockResolvedValue(null), 0],
    ["address binding", () => (db.updateError = true), 0],
    ["pairing code", () => m.pair.mockResolvedValue(null), 2],
  ])("reports the old one gone: %s", async (_, arrange, path) => {
    arrange();
    expect(await PATHS[path][1](OLD_ID)).toMatchObject({
      error: NOT_SAVED_ERROR,
      removed: true,
    });
  });
});

describe("what never replaces", () => {
  it("is a reconnect", async () => {
    await ensureBridgePrinter(BOOTH, {
      createIfMissing: false,
      replacePrinterId: OLD_ID,
    });
    expect(db.printers).toHaveLength(1);
  });

  it("is the same model", async () => {
    hold(old({ catalog_id: "niimbot-b1", connector: "bridge" }));
    expect(
      await ensureBridgePrinter(BOOTH, { replacePrinterId: OLD_ID }),
    ).toEqual({ success: true });
    expect(await createBridgePairingCode(BOOTH, OLD_ID)).toMatchObject({
      ok: true,
    });
    expect(db.printers).toHaveLength(1);
    expect(m.create).not.toHaveBeenCalled();
  });
});

// Both requests read the old row before either deletes it.
describe.each([PATHS[0], PATHS[1], PATHS[3]])(
  "two replacements by %s at once",
  (name, run) => {
    it("lets one save and tells the other the printer changed", async () => {
      // Feie: two different units, so each request claims its own serial.
      const results = await Promise.all([
        run(OLD_ID, "NEWSN"),
        run(OLD_ID, "OTHERSN"),
      ]);

      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.find((result) => !result.ok)).toMatchObject({
        error: PRINTER_CHANGED_ERROR,
      });
      expect(m.log.filter((step) => step === "delete")).toHaveLength(2);
      expect(m.create).toHaveBeenCalledTimes(1);
      expect(db.audit).toHaveLength(1);
      expect(m.log.filter((step) => step === "unregister OLDSN")).toHaveLength(
        1,
      );
      // The loser leaves its claim with the maker: it cannot tell whether the
      // winner is about to save that serial.
      if (name === "Feie") {
        expect(m.log).not.toContain("unregister NEWSN");
        expect(m.log).not.toContain("unregister OTHERSN");
      }
    });
  },
);

describe("swapping in another unit of the same Feie model", () => {
  const add = (sn: string) =>
    registerBrandCloudPrinter(BOOTH, "feie-fp-n20h", { sn, key: "KEY" });

  it("frees the old serial once the new one is saved", async () => {
    expect(await add("NEWSN")).toMatchObject({ ok: true });
    expect(m.unregister).toHaveBeenCalledExactlyOnceWith("OLDSN");
    expect(m.create).not.toHaveBeenCalled();
  });

  it("keeps a serial that is added again", async () => {
    await add("OLDSN");
    expect(m.unregister).not.toHaveBeenCalled();
  });

  it("keeps a serial another row holds", async () => {
    db.printers.push(old({ id: OTHER_ID, location_id: "elsewhere" }));
    await add("NEWSN");
    expect(m.unregister).not.toHaveBeenCalled();
  });

  it("keeps the old serial when the new one is not saved", async () => {
    db.updateError = true;
    await add("NEWSN");
    expect(m.unregister).not.toHaveBeenCalledWith("OLDSN");
  });

  it("still succeeds when the maker cannot free it", async () => {
    m.unregister.mockRejectedValue(new Error("down"));
    expect(await add("NEWSN")).toMatchObject({ ok: true });
  });
});

it("keeps the winner's serial when both Feie requests claim the same one", async () => {
  const add = () =>
    registerBrandCloudPrinter(
      BOOTH,
      "feie-fp-n80wc",
      { sn: "NEWSN", key: "KEY" },
      OLD_ID,
    );
  const results = await Promise.all([add(), add()]);

  expect(results.filter((result) => result.ok)).toHaveLength(1);
  expect(m.unregister).not.toHaveBeenCalledWith("NEWSN");
});

describe("the old serial on a replacement", () => {
  const replace = () => createPrinterUrl(BOOTH, "star-mc-label2", OLD_ID);

  it("stays registered while another booth's printer holds it", async () => {
    db.printers.push(old({ id: OTHER_ID, location_id: "elsewhere" }));
    expect(await replace()).toMatchObject({ ok: true });
    expect(m.unregister).not.toHaveBeenCalled();
  });

  it("stays registered when that cannot be checked", async () => {
    db.holderError = true;
    expect(await replace()).toMatchObject({ ok: true });
    expect(m.unregister).not.toHaveBeenCalled();
  });
});
