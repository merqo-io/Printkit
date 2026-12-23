import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  requireAdmin,
  writeAudit,
  getPrinterByLocation,
  createPrinter,
  mintDeviceCredential,
  maybeSingle,
  update,
  updateResult,
  filters,
} = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  writeAudit: vi.fn(),
  getPrinterByLocation: vi.fn(),
  createPrinter: vi.fn(),
  mintDeviceCredential: vi.fn(),
  maybeSingle: vi.fn(),
  update: vi.fn(),
  updateResult: vi.fn(),
  filters: vi.fn(),
}));

vi.mock("@/lib/admin/access", () => ({ requireAdmin }));
vi.mock("@/lib/admin/audit", () => ({ writeAudit }));
vi.mock("@/lib/printers", () => ({ createPrinter, getPrinterByLocation }));
vi.mock("@/lib/device-credentials", () => ({ mintDeviceCredential }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => {
    const query = {
      eq: (column: string, value: unknown) => {
        filters(column, value);
        return query;
      },
      maybeSingle,
    };
    return {
      from: () => ({
        select: () => query,
        update: (values: unknown) => {
          update(values);
          return { eq: async () => updateResult() };
        },
      }),
    };
  },
}));

import { startVirtualPrinter } from "./actions";

const LOCATION = "11111111-1111-4111-8111-111111111111";

const nothingWritten = () => {
  expect(createPrinter).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
  expect(mintDeviceCredential).not.toHaveBeenCalled();
};

describe("startVirtualPrinter", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireAdmin.mockResolvedValue({ user: { id: "admin-1" } });
    maybeSingle.mockResolvedValue({ data: { id: LOCATION }, error: null });
    getPrinterByLocation.mockResolvedValue(null);
    createPrinter.mockResolvedValue({ id: "printer-1" });
    writeAudit.mockResolvedValue(true);
    mintDeviceCredential.mockResolvedValue("tok");
    updateResult.mockReturnValue({ error: null });
  });

  it("refuses a non-admin before reading anything", async () => {
    requireAdmin.mockRejectedValue(new Error("404"));
    await expect(startVirtualPrinter(LOCATION)).rejects.toThrow("404");
    expect(maybeSingle).not.toHaveBeenCalled();
    nothingWritten();
  });

  it("refuses an id that is not a UUID", async () => {
    expect((await startVirtualPrinter("nope")).ok).toBe(false);
    expect(maybeSingle).not.toHaveBeenCalled();
  });

  it("starts for the admin's own active booth with a neutral name", async () => {
    await expect(startVirtualPrinter(LOCATION)).resolves.toEqual({
      ok: true,
      token: "tok",
      printerId: "printer-1",
    });
    expect(filters.mock.calls).toEqual([
      ["id", LOCATION],
      ["vendor_id", "admin-1"],
      ["active", true],
    ]);
    expect(createPrinter).toHaveBeenCalledWith({
      vendorId: "admin-1",
      locationId: LOCATION,
      catalogId: "virtual",
      displayName: "Label printer",
    });
    expect(writeAudit).toHaveBeenCalledWith({
      adminId: "admin-1",
      action: "virtual_printer_started",
      targetId: LOCATION,
      detail: { printerId: null },
    });
    expect(writeAudit.mock.invocationCallOrder[0]).toBeLessThan(
      createPrinter.mock.invocationCallOrder[0],
    );
  });

  it("refuses another vendor's booth", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await startVirtualPrinter(LOCATION)).ok).toBe(false);
    expect(writeAudit).not.toHaveBeenCalled();
    nothingWritten();
  });

  it("reports a failed booth read as a failure", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(startVirtualPrinter(LOCATION)).resolves.toEqual({
      ok: false,
      error: "Could not check that booth. Try again.",
    });
    nothingWritten();
  });

  it("refuses a booth with a real printer", async () => {
    getPrinterByLocation.mockResolvedValue({ id: "p", catalog_id: "star" });
    expect((await startVirtualPrinter(LOCATION)).ok).toBe(false);
    expect(writeAudit).not.toHaveBeenCalled();
    nothingWritten();
  });

  it("writes and mints nothing when the audit write fails", async () => {
    writeAudit.mockResolvedValue(false);
    await expect(startVirtualPrinter(LOCATION)).resolves.toEqual({
      ok: false,
      error: "Could not record this in the activity log. Try again.",
    });
    nothingWritten();
  });

  it("leaves an old row untouched when the audit write fails", async () => {
    getPrinterByLocation.mockResolvedValue({
      id: "p",
      catalog_id: "virtual",
      display_name: "Virtual printer",
    });
    writeAudit.mockResolvedValue(false);
    expect((await startVirtualPrinter(LOCATION)).ok).toBe(false);
    nothingWritten();
  });

  it.each([
    ["renames a row that still has the old name", "Virtual printer", 1],
    ["keeps any other name", "Front counter", 0],
  ])("%s", async (_name, display_name, renames) => {
    getPrinterByLocation.mockResolvedValue({
      id: "p",
      catalog_id: "virtual",
      display_name,
    });
    expect((await startVirtualPrinter(LOCATION)).ok).toBe(true);
    expect(createPrinter).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(renames);
    if (renames)
      expect(update).toHaveBeenCalledWith({ display_name: "Label printer" });
  });

  it("still starts when the rename fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getPrinterByLocation.mockResolvedValue({
      id: "p",
      catalog_id: "virtual",
      display_name: "Virtual printer",
    });
    updateResult.mockReturnValue({ error: { message: "boom" } });
    expect((await startVirtualPrinter(LOCATION)).ok).toBe(true);
  });
});
