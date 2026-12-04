import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import { countWaitingJobs } from "./waiting-jobs";

function client(result: { count: number | null; error: unknown }) {
  const inMock = vi.fn().mockResolvedValue(result);
  const chain = {
    select: () => chain,
    eq: () => chain,
    in: inMock,
  };
  return {
    supabase: { from: () => chain } as unknown as SupabaseClient<
      Database,
      "printkit"
    >,
    inMock,
  };
}

describe("countWaitingJobs", () => {
  it("skips the read when no booth is offline", async () => {
    const { supabase, inMock } = client({ count: 5, error: null });
    expect(await countWaitingJobs(supabase, "v1", [])).toBe(0);
    expect(inMock).not.toHaveBeenCalled();
  });

  it("returns the queued count for offline booths", async () => {
    const { supabase, inMock } = client({ count: 2, error: null });
    expect(await countWaitingJobs(supabase, "v1", ["loc-1"])).toBe(2);
    expect(inMock).toHaveBeenCalledWith("location_id", ["loc-1"]);
  });

  it("returns zero on a read error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = client({ count: null, error: { message: "boom" } });
    expect(await countWaitingJobs(supabase, "v1", ["loc-1"])).toBe(0);
  });

  it("treats a null count as zero", async () => {
    const { supabase } = client({ count: null, error: null });
    expect(await countWaitingJobs(supabase, "v1", ["loc-1"])).toBe(0);
  });
});
