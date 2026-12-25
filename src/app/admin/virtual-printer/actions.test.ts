import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeDb, type Row } from "@/lib/admin/fake-db.test-support";

const {
  requireAdmin,
  getPrinterByLocation,
  createPrinter,
  mintDeviceCredential,
  db,
} = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getPrinterByLocation: vi.fn(),
  createPrinter: vi.fn(),
  mintDeviceCredential: vi.fn(),
  db: { current: null as unknown },
}));

vi.mock("@/lib/admin/access", () => ({ requireAdmin }));
vi.mock("@/lib/printers", () => ({ createPrinter, getPrinterByLocation }));
vi.mock("@/lib/device-credentials", () => ({ mintDeviceCredential }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => db.current,
}));

import { startVirtualPrinter } from "./actions";

const LOCATION = "11111111-1111-4111-8111-111111111111";
const NOT_AVAILABLE = {
  success: false,
  error: "That booth is not available. Reload the page.",
};

let log: string[] = [];

function seed({
  booth = {},
  listed = [],
  failures = {},
}: {
  booth?: Row;
  listed?: string[];
  failures?: Record<string, { message: string; code?: string }>;
} = {}) {
  const fake = fakeDb(
    {
      print_locations: [
        {
          id: LOCATION,
          vendor_id: "admin-1",
          source_kit: "qkit",
          active: true,
          ...booth,
        },
      ],
      showcase_vendors: listed.map((vendor_id) => ({ vendor_id })),
      printers: [{ id: "p", display_name: "Virtual printer" }],
      admin_audit: [],
    },
    failures,
  );
  db.current = fake.client;
  log = fake.log;
  audit = fake.tables.admin_audit;
  return fake;
}

let audit: Row[] = [];

const nothingWritten = () => {
  expect(createPrinter).not.toHaveBeenCalled();
  expect(log.filter((entry) => !entry.endsWith(".select"))).toEqual([]);
  expect(audit).toEqual([]);
  expect(mintDeviceCredential).not.toHaveBeenCalled();
};

describe("startVirtualPrinter", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireAdmin.mockResolvedValue({ user: { id: "admin-1" } });
    getPrinterByLocation.mockResolvedValue(null);
    createPrinter.mockResolvedValue({ id: "printer-1" });
    mintDeviceCredential.mockResolvedValue("tok");
    seed();
  });

  it("refuses a non-admin before reading anything", async () => {
    requireAdmin.mockRejectedValue(new Error("404"));
    await expect(startVirtualPrinter(LOCATION)).rejects.toThrow("404");
    expect(log).toEqual([]);
    nothingWritten();
  });

  it("refuses an id that is not a UUID", async () => {
    expect((await startVirtualPrinter("nope")).success).toBe(false);
    expect(log).toEqual([]);
  });

  it("starts for the admin's own active booth with a neutral name", async () => {
    await expect(startVirtualPrinter(LOCATION)).resolves.toEqual({
      success: true,
      token: "tok",
      printerId: "printer-1",
    });
    expect(createPrinter).toHaveBeenCalledWith({
      vendorId: "admin-1",
      locationId: LOCATION,
      catalogId: "virtual",
      displayName: "Label printer",
    });
    const started = {
      admin_id: "admin-1",
      action: "printkit.virtual_printer.start",
      target_id: LOCATION,
      detail: {
        printerId: null,
        vendorId: "admin-1",
        showcase: false,
        outcome: "started",
      },
    };
    expect(audit).toMatchObject([
      started,
      { detail: { outcome: "completed" } },
    ]);
    expect(JSON.stringify(audit)).not.toContain("tok");
  });

  it("logs the started row before creating the printer", async () => {
    let rowsAtCreate = 0;
    createPrinter.mockImplementation(async () => {
      rowsAtCreate = audit.length;
      return { id: "printer-1" };
    });
    await startVirtualPrinter(LOCATION);
    expect(rowsAtCreate).toBe(1);
  });

  it.each([
    [
      "the printer cannot be created",
      () => createPrinter.mockResolvedValue(null),
    ],
    ["no token is minted", () => mintDeviceCredential.mockResolvedValue(null)],
    [
      "minting throws",
      () => mintDeviceCredential.mockRejectedValue(new Error("boom")),
    ],
  ])("records a failed outcome when %s", async (_name, arrange) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    arrange();
    expect((await startVirtualPrinter(LOCATION)).success).toBe(false);
    expect(audit).toMatchObject([
      { detail: { outcome: "started" } },
      { detail: { outcome: "failed" } },
    ]);
  });

  it.each([
    ["without the showcase table", { code: "PGRST205", message: "no table" }],
    ["when the showcase read fails", { code: "XX000", message: "boom" }],
  ])("starts for the admin's own booth %s", async (_name, error) => {
    seed({ failures: { "showcase_vendors.select": error } });
    expect((await startVirtualPrinter(LOCATION)).success).toBe(true);
  });

  it("starts for the admin's own bench booth", async () => {
    seed({ booth: { source_kit: "printkit-bench" } });
    expect((await startVirtualPrinter(LOCATION)).success).toBe(true);
  });

  it("starts for a showcase account's booth under that vendor", async () => {
    seed({ booth: { vendor_id: "vendor-2" }, listed: ["vendor-2"] });
    expect((await startVirtualPrinter(LOCATION)).success).toBe(true);
    expect(createPrinter).toHaveBeenCalledWith(
      expect.objectContaining({ vendorId: "vendor-2" }),
    );
    expect(audit[0]).toMatchObject({
      admin_id: "admin-1",
      detail: { printerId: null, vendorId: "vendor-2", showcase: true },
    });
  });

  const theirs = { vendor_id: "vendor-2" };
  it.each([
    ["an unlisted vendor's booth", { booth: theirs, listed: ["vendor-3"] }],
    [
      "a booth when the showcase lookup fails",
      {
        booth: theirs,
        listed: ["vendor-2"],
        failures: {
          "showcase_vendors.select": { code: "XX000", message: "boom" },
        },
      },
    ],
    [
      "a booth when the showcase table is missing",
      {
        booth: theirs,
        failures: {
          "showcase_vendors.select": { code: "42P01", message: "no table" },
        },
      },
    ],
    [
      "an inactive showcase booth",
      { booth: { ...theirs, active: false }, listed: ["vendor-2"] },
    ],
    ["an inactive own booth", { booth: { active: false } }],
    [
      "a showcase account's bench booth",
      {
        booth: { ...theirs, source_kit: "printkit-bench" },
        listed: ["vendor-2"],
      },
    ],
    ["a booth that does not exist", { booth: { id: "other" } }],
  ])("refuses %s", async (_name, setup) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    seed(setup);
    await expect(startVirtualPrinter(LOCATION)).resolves.toEqual(NOT_AVAILABLE);
    nothingWritten();
  });

  it("reports a failed booth read as a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    seed({ failures: { "print_locations.select": { message: "boom" } } });
    await expect(startVirtualPrinter(LOCATION)).resolves.toEqual({
      success: false,
      error: "Could not check that booth. Try again.",
    });
    nothingWritten();
  });

  it("refuses a showcase booth with a real printer", async () => {
    seed({ booth: theirs, listed: ["vendor-2"] });
    getPrinterByLocation.mockResolvedValue({ id: "p", catalog_id: "star" });
    expect((await startVirtualPrinter(LOCATION)).success).toBe(false);
    nothingWritten();
  });

  it("refuses a booth with a real printer", async () => {
    getPrinterByLocation.mockResolvedValue({ id: "p", catalog_id: "star" });
    expect((await startVirtualPrinter(LOCATION)).success).toBe(false);
    nothingWritten();
  });

  it.each([
    ["an own booth", {}],
    ["a showcase booth", { booth: theirs, listed: ["vendor-2"] }],
    ["a row with the old name", {}],
  ])(
    "writes and mints nothing when the audit write fails: %s",
    async (_n, setup) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      seed({
        ...setup,
        failures: { "admin_audit.insert": { message: "boom" } },
      });
      getPrinterByLocation.mockResolvedValue({
        id: "p",
        catalog_id: "virtual",
        display_name: "Virtual printer",
      });
      expect((await startVirtualPrinter(LOCATION)).success).toBe(false);
      expect(createPrinter).not.toHaveBeenCalled();
      expect(mintDeviceCredential).not.toHaveBeenCalled();
      expect(log).not.toContain("printers.update");
    },
  );

  it.each([
    ["renames a row that still has the old name", "Virtual printer", 1],
    ["keeps any other name", "Front counter", 0],
  ])("%s", async (_name, display_name, renames) => {
    const fake = seed();
    getPrinterByLocation.mockResolvedValue({
      id: "p",
      catalog_id: "virtual",
      display_name,
    });
    expect((await startVirtualPrinter(LOCATION)).success).toBe(true);
    expect(createPrinter).not.toHaveBeenCalled();
    expect(log.filter((entry) => entry === "printers.update")).toHaveLength(
      renames,
    );
    if (renames)
      expect(fake.tables.printers[0].display_name).toBe("Label printer");
  });

  it("still starts when the rename fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    seed({ failures: { "printers.update": { message: "boom" } } });
    getPrinterByLocation.mockResolvedValue({
      id: "p",
      catalog_id: "virtual",
      display_name: "Virtual printer",
    });
    expect((await startVirtualPrinter(LOCATION)).success).toBe(true);
  });
});
