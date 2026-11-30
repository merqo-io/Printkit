import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import { hasStickerDesign } from "./sticker-design-status";

function client(result: {
  data: { id: string }[] | null;
  error: { message: string } | null;
}) {
  const query = {
    select: () => query,
    eq: () => query,
    limit: () => Promise.resolve(result),
  };
  return { from: () => query } as unknown as SupabaseClient<
    Database,
    "printkit"
  >;
}

describe("hasStickerDesign", () => {
  it("is true when an active design exists", async () => {
    expect(
      await hasStickerDesign(
        client({ data: [{ id: "t1" }], error: null }),
        "v",
      ),
    ).toBe(true);
  });

  it("is false when the vendor has no design", async () => {
    expect(await hasStickerDesign(client({ data: [], error: null }), "v")).toBe(
      false,
    );
  });

  it("treats a read error as designed and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await hasStickerDesign(
        client({ data: null, error: { message: "boom" } }),
        "v",
      ),
    ).toBe(true);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
