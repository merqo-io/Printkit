import { describe, it, expect, vi, beforeEach } from "vitest";

const writes = vi.hoisted(() => ({
  createBenchBooth: vi.fn(),
  renameBenchBooth: vi.fn(),
  deleteBenchBooth: vi.fn(),
}));
vi.mock("@/lib/admin/access", () => ({
  requireAdmin: async () => ({ user: { id: "admin" } }),
}));
vi.mock("@/lib/admin/bench", () => ({ BENCH_LABEL_MAX: 128, ...writes }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  createBoothAction,
  deleteBoothAction,
  renameBoothAction,
} from "./actions";

const ID = "8a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";

beforeEach(() => {
  vi.clearAllMocks();
  for (const write of Object.values(writes)) {
    write.mockResolvedValue({ ok: true });
  }
});

describe("bench booth actions", () => {
  it("trim the name and act as the signed-in admin", async () => {
    await createBoothAction("  Desk ");
    await renameBoothAction(ID, " Shelf ");
    await deleteBoothAction(ID);
    expect(writes.createBenchBooth).toHaveBeenCalledWith("admin", "Desk");
    expect(writes.renameBenchBooth).toHaveBeenCalledWith("admin", ID, "Shelf");
    expect(writes.deleteBenchBooth).toHaveBeenCalledWith("admin", ID);
  });

  it("refuse a blank or too long name and a malformed id", async () => {
    for (const result of [
      await createBoothAction("   "),
      await createBoothAction("a".repeat(129)),
      await renameBoothAction(ID, ""),
      await renameBoothAction("nope", "Desk"),
      await deleteBoothAction("nope"),
    ]) {
      expect(result).toMatchObject({ ok: false });
    }
    for (const write of Object.values(writes)) {
      expect(write).not.toHaveBeenCalled();
    }
  });
});
