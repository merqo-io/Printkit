import { describe, it, expect, vi, beforeEach } from "vitest";

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import {
  findBenchBooth,
  insertBenchBooth,
  listBenchBooths,
  removeBenchBooth,
  updateBenchBooth,
} from "./bench";
import { fakeDb, type Row } from "./fake-db.test-support";

const booth = (id: string, vendor_id: string, source_kit: string): Row => ({
  id,
  vendor_id,
  source_kit,
  label: `label ${id}`,
  created_at: "2026-12-23T01:00:00Z",
});

function setUp(failures: Record<string, { message: string }> = {}) {
  const db = fakeDb(
    {
      print_locations: [
        booth("mine", "admin", "printkit-bench"),
        booth("vendor-booth", "admin", "qkit"),
        booth("theirs", "other", "printkit-bench"),
      ],
      print_jobs: [
        { id: "j1", vendor_id: "admin", location_id: "mine" },
        { id: "j2", vendor_id: "admin", location_id: "vendor-booth" },
        { id: "j3", vendor_id: "other", location_id: "theirs" },
      ],
    },
    failures,
  );
  createServiceClient.mockResolvedValue(db.client);
  return db;
}

const ids = (rows: Row[]) => rows.map((row) => row.id);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("listBenchBooths", () => {
  it("lists only this admin's bench booths", async () => {
    setUp();
    expect(await listBenchBooths("admin")).toEqual({
      status: "ok",
      booths: [
        {
          id: "mine",
          label: "label mine",
          createdAt: "2026-12-23T01:00:00Z",
        },
      ],
    });
  });

  it("reports a failed read as failed, not empty", async () => {
    setUp({ "print_locations.select": { message: "boom" } });
    expect(await listBenchBooths("admin")).toEqual({ status: "failed" });

    createServiceClient.mockRejectedValue(new Error("no key"));
    expect(await listBenchBooths("admin")).toEqual({ status: "failed" });
  });
});

describe("insertBenchBooth", () => {
  it("creates an active bench booth owned by the admin", async () => {
    const db = setUp();
    expect(await insertBenchBooth("admin", "new", "Desk")).toEqual({
      success: true,
    });
    expect(db.log).toEqual(["print_locations.insert"]);
    const created = db.tables.print_locations.at(-1)!;
    expect(created).toMatchObject({
      id: "new",
      vendor_id: "admin",
      source_kit: "printkit-bench",
      label: "Desk",
      active: true,
    });
    expect(created.source_ref).not.toBe(created.id);
  });

  it("reports a failed insert", async () => {
    setUp({ "print_locations.insert": { message: "boom" } });
    expect(await insertBenchBooth("admin", "new", "Desk")).toMatchObject({
      success: false,
    });
  });
});

describe("updateBenchBooth", () => {
  it("renames only the admin's bench booth", async () => {
    const db = setUp();
    expect(await updateBenchBooth("admin", "mine", "Desk")).toEqual({
      success: true,
    });
    expect(db.tables.print_locations[0].label).toBe("Desk");
  });
});

describe("removeBenchBooth", () => {
  it("removes the booth's jobs before the booth, and nothing else", async () => {
    const db = setUp();
    expect(await removeBenchBooth("admin", "mine")).toEqual({ success: true });
    expect(db.log).toEqual(["print_jobs.delete", "print_locations.delete"]);
    expect(ids(db.tables.print_locations)).toEqual(["vendor-booth", "theirs"]);
    expect(ids(db.tables.print_jobs)).toEqual(["j2", "j3"]);
  });

  it("keeps the booth when its jobs cannot be deleted", async () => {
    const db = setUp({ "print_jobs.delete": { message: "boom" } });
    expect(await removeBenchBooth("admin", "mine")).toMatchObject({
      success: false,
    });
    expect(db.log).not.toContain("print_locations.delete");
  });

  it("says so when the booth stays after its jobs went", async () => {
    setUp({ "print_locations.delete": { message: "boom" } });
    expect(await removeBenchBooth("admin", "mine")).toEqual({
      success: false,
      error:
        "Deleted the test prints but not the booth. Try deleting it again.",
    });
  });
});

describe("findBenchBooth", () => {
  it("returns the admin's bench booth", async () => {
    setUp();
    expect(await findBenchBooth("admin", "mine", "rename")).toEqual({
      success: true,
      label: "label mine",
    });
  });

  it.each(["vendor-booth", "theirs", "gone"])(
    "does not find %s",
    async (id) => {
      setUp();
      expect(await findBenchBooth("admin", id, "delete")).toEqual({
        success: false,
        error: "Booth not found. Reload the page.",
      });
    },
  );
});
