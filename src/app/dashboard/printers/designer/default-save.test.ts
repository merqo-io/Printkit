import { describe, expect, it, vi } from "vitest";
import { startTemplateFor } from "@/lib/sticker-start";

// The real renderer runs, so these cover the designs a vendor actually starts from.
const booth = "11111111-1111-4111-8111-111111111111";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: null, error: null }),
    };
    const owned = {
      ...query,
      select: () => owned,
      eq: () => owned,
      maybeSingle: async () => ({ data: { id: booth }, error: null }),
    };
    return {
      user: { id: "vendor" },
      supabase: {
        from: (table: string) => (table === "print_locations" ? owned : query),
      },
    };
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({
    rpc: async () => ({ data: "template", error: null }),
  }),
}));
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: async () => true,
  RATE_WINDOW_SECONDS: 60,
}));
import { saveStickerDesign } from "./actions";

describe("saving an unedited starting design", () => {
  it.each([
    [50, 30],
    [40, 60],
    [40, 55],
    [30, 20],
    [50, 25],
  ])("saves on a %i x %i mm printer", async (labelWidthMm, labelHeightMm) => {
    const design = startTemplateFor({
      connector: "cloud_poll",
      labelWidthMm,
      labelHeightMm,
    });

    expect(await saveStickerDesign(booth, design)).toEqual({ ok: true });
  });

  it("saves the design offered without a printer", async () => {
    expect(await saveStickerDesign(booth, startTemplateFor())).toEqual({
      ok: true,
    });
  });
});
