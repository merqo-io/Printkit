import { describe, it, expect, vi, beforeEach } from "vitest";

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import {
  createBenchBooth,
  deleteBenchBooth,
  listBenchBooths,
  renameBenchBooth,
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

describe("createBenchBooth", () => {
  it("logs, then creates an active bench booth owned by the admin", async () => {
    const db = setUp();
    expect(await createBenchBooth("admin", "Desk")).toEqual({ ok: true });
    expect(db.log).toEqual(["admin_audit.insert", "print_locations.insert"]);
    const created = db.tables.print_locations.at(-1)!;
    expect(created).toMatchObject({
      vendor_id: "admin",
      source_kit: "printkit-bench",
      label: "Desk",
      active: true,
    });
    expect(created.source_ref).not.toBe(created.id);
    expect(db.tables.admin_audit).toEqual([
      {
        admin_id: "admin",
        action: "bench_booth_created",
        target_id: created.id,
        detail: { label: "Desk" },
      },
    ]);
  });

  it("reports a failed insert", async () => {
    setUp({ "print_locations.insert": { message: "boom" } });
    expect(await createBenchBooth("admin", "Desk")).toMatchObject({
      ok: false,
    });
  });
});

describe("renameBenchBooth", () => {
  it("renames and logs the old and new name", async () => {
    const db = setUp();
    expect(await renameBenchBooth("admin", "mine", "Desk")).toEqual({
      ok: true,
    });
    expect(db.tables.print_locations[0].label).toBe("Desk");
    expect(db.tables.admin_audit).toEqual([
      expect.objectContaining({
        action: "bench_booth_renamed",
        target_id: "mine",
        detail: { from: "label mine", to: "Desk" },
      }),
    ]);
  });
});

describe("deleteBenchBooth", () => {
  it("removes the booth's jobs before the booth, and nothing else", async () => {
    const db = setUp();
    expect(await deleteBenchBooth("admin", "mine")).toEqual({ ok: true });
    expect(db.log).toEqual([
      "print_locations.select",
      "admin_audit.insert",
      "print_jobs.delete",
      "print_locations.delete",
    ]);
    expect(ids(db.tables.print_locations)).toEqual(["vendor-booth", "theirs"]);
    expect(ids(db.tables.print_jobs)).toEqual(["j2", "j3"]);
    expect(db.tables.admin_audit).toEqual([
      expect.objectContaining({
        action: "bench_booth_deleted",
        detail: { label: "label mine" },
      }),
    ]);
  });

  it("keeps the booth when its jobs cannot be deleted", async () => {
    const db = setUp({ "print_jobs.delete": { message: "boom" } });
    expect(await deleteBenchBooth("admin", "mine")).toMatchObject({
      ok: false,
    });
    expect(db.log).not.toContain("print_locations.delete");
  });

  it("says so when the booth stays after its jobs went", async () => {
    setUp({ "print_locations.delete": { message: "boom" } });
    expect(await deleteBenchBooth("admin", "mine")).toEqual({
      ok: false,
      error:
        "Deleted the test prints but not the booth. Try deleting it again.",
    });
  });
});

const WRITES: [string, (id: string) => Promise<unknown>][] = [
  ["rename", (id) => renameBenchBooth("admin", id, "Desk")],
  ["delete", (id) => deleteBenchBooth("admin", id)],
];

describe.each(WRITES)("%s of a booth", (_name, write) => {
  it.each([
    ["a vendor's booth", "vendor-booth"],
    ["another admin's bench booth", "theirs"],
    ["a missing booth", "gone"],
  ])("changes nothing for %s and logs nothing", async (_case, id) => {
    const db = setUp();
    const before = structuredClone(db.tables);
    expect(await write(id)).toEqual({
      ok: false,
      error: "Booth not found. Reload the page.",
    });
    expect(db.tables).toEqual(before);
  });

  it("changes nothing when the booth cannot be read", async () => {
    const db = setUp({ "print_locations.select": { message: "boom" } });
    expect(await write("mine")).toMatchObject({ ok: false });
    expect(db.log).toEqual(["print_locations.select"]);
  });
});

describe("a failed audit write", () => {
  it.each([["create", () => createBenchBooth("admin", "Desk")], ...WRITES])(
    "stops %s before any change",
    async (_name, write) => {
      const db = setUp({ "admin_audit.insert": { message: "boom" } });
      const before = structuredClone(db.tables);
      expect(await write("mine")).toEqual({
        ok: false,
        error: "Could not record this in the activity log. Try again.",
      });
      expect(db.tables).toEqual(before);
    },
  );
});
