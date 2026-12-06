import { describe, it, expect, vi, beforeEach } from "vitest";

const maybeSingle = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: vi.fn(async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  })),
}));

import { isPlatformAdmin } from "@/lib/platform-admin";

describe("isPlatformAdmin", () => {
  beforeEach(() => {
    maybeSingle.mockReset();
  });

  it("is true when an admin row exists", async () => {
    maybeSingle.mockResolvedValue({ data: { user_id: "u" }, error: null });
    expect(await isPlatformAdmin("u")).toBe(true);
  });

  it("is false when there is no row", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await isPlatformAdmin("u")).toBe(false);
  });

  it("fails closed on a query error", async () => {
    maybeSingle.mockResolvedValue({ data: { user_id: "u" }, error: {} });
    expect(await isPlatformAdmin("u")).toBe(false);
  });

  it("fails closed when the client throws", async () => {
    maybeSingle.mockRejectedValue(new Error("boom"));
    expect(await isPlatformAdmin("u")).toBe(false);
  });
});
