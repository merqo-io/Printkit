import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vendor-session", () => ({ getVendorSession: session }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/connectors/vendor-cloud/drivers", () => ({
  getVendorCloudDriver: () => null,
}));
const access = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vendor-entitlement", () => ({
  LABELS_UPGRADE_MESSAGE: "Needs a paid plan.",
  vendorHasLabelAccess: access,
}));
const dispatch = vi.hoisted(() => vi.fn());
const dispatchMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/job-dispatch", () => ({
  dispatchJob: dispatch,
  dispatchJobs: dispatchMany,
}));
const insertPair = vi.hoisted(() => vi.fn());
vi.mock("@/lib/print-jobs", () => ({ insertReceiptPair: insertPair }));

const state = vi.hoisted(() => ({
  printer: null as {
    display_name: string;
    last_seen_at: string | null;
    catalog_id: string;
  } | null,
  recent: [] as { id: string; created_at?: string }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({
      from: (table: string) => {
        if (table === "printers") {
          const read = {
            eq: () => read,
            maybeSingle: () =>
              Promise.resolve({ data: state.printer, error: null }),
          };
          return { select: () => read };
        }
        const chain = {
          eq: () => chain,
          gte: () => chain,
          order: () => chain,
          limit: () => Promise.resolve({ data: state.recent, error: null }),
        };
        return { select: () => chain };
      },
    }),
}));

import { sendTestReceipt } from "./actions";

const L = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.resetAllMocks();
  session.mockResolvedValue({ user: { id: "vendor-a" } });
  state.printer = {
    display_name: "Booth A",
    last_seen_at: null,
    catalog_id: "virtual",
  };
  state.recent = [];
  access.mockResolvedValue(true);
  dispatch.mockResolvedValue(undefined);
  dispatchMany.mockReset().mockResolvedValue(undefined);
  insertPair.mockResolvedValue({
    ok: true,
    jobIds: { customer: "job-c", kitchen: "job-k" },
    replayed: false,
  });
});

describe("sendTestReceipt", () => {
  it("queues a customer and kitchen copy and dispatches both", async () => {
    const result = await sendTestReceipt(L);

    expect(result).toEqual({ ok: true, offline: true });
    expect(insertPair).toHaveBeenCalledWith(
      expect.objectContaining({
        vendorId: "vendor-a",
        locationId: L,
        payload: expect.objectContaining({
          _printkit_receipt: "v1",
          vendor_name: "Booth A",
          paid: false,
        }),
      }),
    );
    expect(dispatchMany).toHaveBeenCalledWith(["job-c", "job-k"]);
  });

  it("trims and truncates a long booth name so the sample stays a valid receipt", async () => {
    state.printer = {
      display_name: `  ${"B".repeat(80)}  `,
      last_seen_at: null,
      catalog_id: "virtual",
    };
    await sendTestReceipt(L);
    expect(insertPair.mock.calls[0][0].payload.vendor_name).toBe(
      "B".repeat(60),
    );
  });

  it("omits a blank booth name", async () => {
    state.printer = {
      display_name: "   ",
      last_seen_at: null,
      catalog_id: "virtual",
    };
    await sendTestReceipt(L);
    expect(insertPair.mock.calls[0][0].payload).not.toHaveProperty(
      "vendor_name",
    );
  });

  it("rejects a malformed location id", async () => {
    expect(await sendTestReceipt("nope")).toMatchObject({ ok: false });
    expect(insertPair).not.toHaveBeenCalled();
  });

  it("refuses a booth with no printer", async () => {
    state.printer = null;
    expect(await sendTestReceipt(L)).toEqual({
      ok: false,
      error: "That booth has no printer to test.",
    });
  });

  it("points a vendor without access to the upgrade", async () => {
    access.mockResolvedValue(false);
    expect(await sendTestReceipt(L)).toMatchObject({
      ok: false,
      error: "Needs a paid plan.",
    });
    expect(insertPair).not.toHaveBeenCalled();
  });

  it("hides an entitlement lookup failure behind a receipt message", async () => {
    access.mockResolvedValue(null);
    expect(await sendTestReceipt(L)).toEqual({
      ok: false,
      error: "Could not send the test receipt.",
    });
  });

  it("refuses a second test inside the cooldown", async () => {
    state.recent = [{ id: "j", created_at: new Date().toISOString() }];
    expect(await sendTestReceipt(L)).toMatchObject({
      ok: false,
      error: expect.stringContaining("A test receipt was just sent"),
    });
    expect(insertPair).not.toHaveBeenCalled();
  });

  it("reports a failed insert", async () => {
    insertPair.mockResolvedValue({ ok: false, status: 500, error: "x" });
    expect(await sendTestReceipt(L)).toEqual({
      ok: false,
      error: "Could not send the test receipt.",
    });
    expect(dispatchMany).not.toHaveBeenCalled();
  });
});
