import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeDb, type Row } from "@/lib/admin/fake-db.test-support";

const { requireAdmin, revalidatePath, db } = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
  db: { current: null as unknown },
}));
vi.mock("@/lib/admin/access", () => ({ requireAdmin }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => db.current,
}));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  createBoothAction,
  deleteBoothAction,
  renameBoothAction,
} from "./actions";

const MINE = "8a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";
const THEIRS = "9a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";
const VENDORS = "7a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";
const GONE = "6a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";
const NOT_FOUND = {
  success: false,
  error: "Booth not found. Reload the page.",
};

const booth = (id: string, vendor_id: string, source_kit: string): Row => ({
  id,
  vendor_id,
  source_kit,
  label: "Old",
});

function seed(failures: Record<string, { message: string }> = {}) {
  const fake = fakeDb(
    {
      print_locations: [
        booth(MINE, "admin", "printkit-bench"),
        booth(THEIRS, "other", "printkit-bench"),
        booth(VENDORS, "admin", "qkit"),
      ],
      print_jobs: [{ id: "j1", vendor_id: "admin", location_id: MINE }],
      admin_audit: [],
    },
    failures,
  );
  db.current = fake.client;
  return fake;
}

const details = (rows: Row[]) =>
  rows.map((row) => row.detail as Record<string, unknown>);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  requireAdmin.mockResolvedValue({ user: { id: "admin" } });
});

type Case = {
  name: string;
  run: () => Promise<unknown>;
  action: string;
  writes: string[];
  detail: object;
};

const ACTIONS: Case[] = [
  {
    name: "create",
    run: () => createBoothAction("  Desk "),
    action: "printkit.bench_booth.create",
    writes: ["print_locations.insert"],
    detail: { label: "Desk" },
  },
  {
    name: "rename",
    run: () => renameBoothAction(MINE, " Desk "),
    action: "printkit.bench_booth.rename",
    writes: ["print_locations.update"],
    detail: { from: "Old", to: "Desk" },
  },
  {
    name: "delete",
    run: () => deleteBoothAction(MINE),
    action: "printkit.bench_booth.delete",
    writes: ["print_jobs.delete", "print_locations.delete"],
    detail: { label: "Old" },
  },
];

describe.each(ACTIONS)("$name booth", ({ run, action, writes, detail }) => {
  const changed = (log: string[]) =>
    log.filter((entry) => !entry.endsWith(".select"));

  it("writes the started row before the change, then completed", async () => {
    const fake = seed();
    await expect(run()).resolves.toEqual({ success: true });
    expect(changed(fake.log)).toEqual([
      "admin_audit.insert",
      ...writes,
      "admin_audit.insert",
    ]);
    const [started, completed] = fake.tables.admin_audit;
    expect(started).toMatchObject({
      admin_id: "admin",
      action,
      detail: { ...detail, outcome: "started" },
    });
    expect(completed.target_id).toBe(started.target_id);
    expect(details(fake.tables.admin_audit)[1]).toMatchObject({
      ...detail,
      outcome: "completed",
      correlationId: details(fake.tables.admin_audit)[0].correlationId,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/bench");
  });

  it("records a failed outcome", async () => {
    const fake = seed({
      [writes.at(-1)!]: { message: "boom" },
    });
    await expect(run()).resolves.toMatchObject({ success: false });
    expect(details(fake.tables.admin_audit).map((d) => d.outcome)).toEqual([
      "started",
      "failed",
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/bench");
  });

  it("changes nothing when the audit write fails", async () => {
    const fake = seed({ "admin_audit.insert": { message: "boom" } });
    const before = structuredClone(fake.tables);
    await expect(run()).resolves.toMatchObject({ success: false });
    expect(fake.tables).toEqual(before);
  });

  it.each(["404", "redirect /mfa"])(
    "does nothing when the access check throws %s",
    async (thrown) => {
      const fake = seed();
      requireAdmin.mockRejectedValue(new Error(thrown));
      await expect(run()).rejects.toThrow(thrown);
      expect(fake.log).toEqual([]);
    },
  );
});

describe.each<[string, (id: string) => Promise<unknown>]>([
  ["rename", (id) => renameBoothAction(id, "Desk")],
  ["delete", (id) => deleteBoothAction(id)],
])("%s of a booth", (_name, run) => {
  it.each([
    ["a vendor's booth", VENDORS],
    ["another admin's bench booth", THEIRS],
    ["a missing booth", GONE],
    ["a malformed id", "nope"],
  ])("changes and logs nothing for %s", async (_case, id) => {
    const fake = seed();
    const before = structuredClone(fake.tables);
    await expect(run(id)).resolves.toEqual(NOT_FOUND);
    expect(fake.tables).toEqual(before);
  });

  it("changes and logs nothing when the booth cannot be read", async () => {
    const fake = seed({ "print_locations.select": { message: "boom" } });
    await expect(run(MINE)).resolves.toMatchObject({ success: false });
    expect(fake.log).toEqual(["print_locations.select"]);
  });
});

it("refuses a blank or too long name without reading or logging", async () => {
  const fake = seed();
  for (const result of [
    await createBoothAction("   "),
    await createBoothAction("a".repeat(129)),
    await renameBoothAction(MINE, ""),
  ]) {
    expect(result).toMatchObject({ success: false });
  }
  expect(fake.log).toEqual([]);
});
