import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeDb } from "@/lib/admin/fake-db.test-support";

const createServiceClient = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import { isShowcaseVendor, listShowcaseVendors } from "./showcase";

const seed = (error?: { message: string; code: string }) =>
  createServiceClient.mockResolvedValue(
    fakeDb(
      {
        showcase_vendors: [
          { vendor_id: "v2", label: "Second", added_at: "2026-02-01" },
          { vendor_id: "v1", label: "First", added_at: "2026-01-01" },
        ],
      },
      error ? { "showcase_vendors.select": error } : {},
    ).client,
  );

const logged = vi.spyOn(console, "error").mockImplementation(() => {});

describe("showcase accounts", () => {
  beforeEach(() => {
    logged.mockClear();
    seed();
  });

  it("lists accounts oldest first", async () => {
    await expect(listShowcaseVendors()).resolves.toEqual({
      status: "ok",
      accounts: [
        { vendorId: "v1", label: "First" },
        { vendorId: "v2", label: "Second" },
      ],
    });
  });

  it("matches only a listed vendor", async () => {
    await expect(isShowcaseVendor("v1")).resolves.toBe(true);
    await expect(isShowcaseVendor("v3")).resolves.toBe(false);
  });

  it.each(["PGRST205", "42P01"])(
    "reads a missing table (%s) as no accounts, quietly",
    async (code) => {
      seed({ code, message: "no table" });
      await expect(listShowcaseVendors()).resolves.toEqual({
        status: "ok",
        accounts: [],
      });
      await expect(isShowcaseVendor("v1")).resolves.toBe(false);
      expect(logged).not.toHaveBeenCalled();
    },
  );

  it("reports and logs any other read error", async () => {
    seed({ code: "XX000", message: "boom" });
    await expect(listShowcaseVendors()).resolves.toEqual({ status: "failed" });
    await expect(isShowcaseVendor("v1")).resolves.toBe(false);
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the client cannot be created", async () => {
    createServiceClient.mockRejectedValue(new Error("down"));
    await expect(listShowcaseVendors()).resolves.toEqual({ status: "failed" });
    await expect(isShowcaseVendor("v1")).resolves.toBe(false);
  });
});
