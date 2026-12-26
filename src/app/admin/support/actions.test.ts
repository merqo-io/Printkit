import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeDb, type Row } from "@/lib/admin/fake-db.test-support";

const { requireAdmin, revalidatePath, db, dispatchJobs, notifyKit, hasAccess } =
  vi.hoisted(() => ({
    requireAdmin: vi.fn(),
    revalidatePath: vi.fn(),
    db: { current: null as unknown },
    dispatchJobs: vi.fn(),
    notifyKit: vi.fn(),
    hasAccess: vi.fn(),
  }));
vi.mock("@/lib/admin/access", () => ({ requireAdmin }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => db.current,
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/job-dispatch", () => ({ dispatchJobs }));
vi.mock("@/lib/kit-callback", async (original) => ({
  ...(await original<typeof import("@/lib/kit-callback")>()),
  notifyKitPrintStatus: notifyKit,
}));
vi.mock("@/lib/vendor-entitlement", () => ({
  LABELS_NOT_ENTITLED: "labels_not_entitled",
  vendorHasLabelAccess: hasAccess,
}));

import { cancelJobAction, reprintJobAction } from "./actions";

const JOB = "8a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";
const OTHER = "9a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6";

const job = (id: string, over: Row = {}): Row => ({
  id,
  vendor_id: "vendor-1",
  status: "failed",
  source_kit: "qkit",
  source_ref: id,
  location_id: "booth-1",
  payload: { customer: "Private Name" },
  batch_id: null,
  job_type: "label",
  failure_reason: "printer_offline",
  ...over,
});

function seed(
  over: Row = {},
  failures: Record<string, { message: string }> = {},
  booth: Row = {},
) {
  const fake = fakeDb(
    {
      print_jobs: [job(JOB, over), job(OTHER, { vendor_id: "vendor-2" })],
      print_locations: [
        { id: "booth-1", vendor_id: "vendor-1", active: true, ...booth },
      ],
      admin_audit: [],
    },
    failures,
  );
  db.current = fake.client;
  return fake;
}

type Fake = ReturnType<typeof seed>;
const row = (fake: Fake, id = JOB) =>
  fake.tables.print_jobs.find((found) => found.id === id)!;
const audits = (fake: Fake) => fake.tables.admin_audit;
const writes = (fake: Fake) => fake.log.filter((e) => !e.endsWith(".select"));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  requireAdmin.mockResolvedValue({ user: { id: "admin" } });
  hasAccess.mockResolvedValue(true);
});

const ACTIONS = [
  {
    name: "reprint",
    run: reprintJobAction,
    action: "printkit.job.reprint",
    from: "failed",
    to: "queued",
    lost: "Someone else already moved this print job.",
  },
  {
    name: "cancel",
    run: cancelJobAction,
    action: "printkit.job.cancel",
    from: "queued",
    to: "failed",
    lost: "Not cancelled. The printer got this print job first, or it is no longer waiting.",
  },
];

describe.each(ACTIONS)("$name", ({ run, action, from, to, lost }) => {
  it("writes the job and an audit row with the reason", async () => {
    const fake = seed({ status: from });
    await expect(run(JOB, " Paper jam ")).resolves.toEqual({ success: true });
    expect(row(fake).status).toBe(to);
    expect(row(fake, OTHER).status).toBe("failed");
    expect(audits(fake)).toHaveLength(2);
    expect(audits(fake)[1]).toMatchObject({
      admin_id: "admin",
      action,
      target_id: JOB,
      detail: {
        vendorId: "vendor-1",
        from,
        reason: "Paper jam",
        outcome: "completed",
      },
    });
    expect(JSON.stringify(audits(fake))).not.toContain("Private Name");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/support");
  });

  it("refuses someone who is not staff before any read", async () => {
    const fake = seed({ status: from });
    requireAdmin.mockRejectedValue(new Error("404"));
    await expect(run(JOB, "x")).rejects.toThrow("404");
    expect(fake.log).toEqual([]);
  });

  it.each([undefined, "   "])("refuses the reason %j", async (reason) => {
    const fake = seed({ status: from });
    await expect(run(JOB, reason)).resolves.toMatchObject({ success: false });
    expect(writes(fake)).toEqual([]);
  });

  it.each([
    ["an id that is not a uuid", "nope", {}],
    ["an unknown job", "7a4f0c1e-2b3d-4c5e-9f60-718293a4b5c6", {}],
    ["a bench job", JOB, { source_kit: "printkit-bench" }],
    ["a test print", JOB, { source_kit: "printkit-test" }],
    ["a sent job", JOB, { status: "sent" }],
    ["a printed job", JOB, { status: "printed" }],
  ])("refuses %s with no write", async (_, id, over) => {
    const fake = seed({ status: from, ...over });
    await expect(run(id, "x")).resolves.toMatchObject({ success: false });
    expect(writes(fake)).toEqual([]);
    expect(dispatchJobs).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("writes nothing when the job cannot be read", async () => {
    const fake = seed(
      { status: from },
      { "print_jobs.select": { message: "down" } },
    );
    await expect(run(JOB, "x")).resolves.toEqual({
      success: false,
      error: "Could not read the print job. Try again.",
    });
    expect(writes(fake)).toEqual([]);
  });

  it("writes nothing when the audit row cannot be written", async () => {
    const fake = seed(
      { status: from },
      { "admin_audit.insert": { message: "down" } },
    );
    await expect(run(JOB, "x")).resolves.toMatchObject({ success: false });
    expect(fake.log).not.toContain("print_jobs.update");
    expect(row(fake).status).toBe(from);
    expect(dispatchJobs).not.toHaveBeenCalled();
  });

  it("reports a lost race and records it as failed", async () => {
    const fake = seed({ status: from });
    // The second access check is the runner's, after the job was read.
    requireAdmin
      .mockResolvedValueOnce({ user: { id: "admin" } })
      .mockImplementationOnce(async () => {
        row(fake).status = "sent";
        return { user: { id: "admin" } };
      });
    await expect(run(JOB, "x")).resolves.toEqual({
      success: false,
      error: lost,
    });
    expect(row(fake).status).toBe("sent");
    expect(audits(fake)[1]).toMatchObject({ detail: { outcome: "failed" } });
    expect(dispatchJobs).not.toHaveBeenCalled();
  });
});

describe("reprint refusals", () => {
  const fixBooth = "The vendor must fix the booth for this print job first.";

  it.each([
    [
      "a purged job",
      { payload: {} },
      {},
      "This print job is too old to reprint.",
    ],
    ["a job with no booth", { location_id: null }, {}, fixBooth],
    ["a switched-off booth", {}, { active: false }, fixBooth],
    ["another vendor's booth", {}, { vendor_id: "vendor-2" }, fixBooth],
  ])("refuses %s with no write", async (_, over, booth, error) => {
    const fake = seed(over, {}, booth);
    await expect(reprintJobAction(JOB, "x")).resolves.toEqual({
      success: false,
      error,
    });
    expect(writes(fake)).toEqual([]);
  });

  it.each([
    [false, "The vendor's plan does not include labels."],
    [null, "Could not check the vendor's plan. Try again."],
  ])("refuses when label access is %s", async (access, error) => {
    hasAccess.mockResolvedValue(access);
    const fake = seed({ job_type: "receipt" });
    await expect(reprintJobAction(JOB, "x")).resolves.toEqual({
      success: false,
      error,
    });
    expect(hasAccess).toHaveBeenCalledWith("vendor-1");
    expect(writes(fake)).toEqual([]);
  });

  it("writes nothing when the booth cannot be read", async () => {
    const fake = seed({}, { "print_locations.select": { message: "down" } });
    await expect(reprintJobAction(JOB, "x")).resolves.toEqual({
      success: false,
      error: "Could not check the booth. Try again.",
    });
    expect(writes(fake)).toEqual([]);
  });

  it("dispatches once and writes no vendor row", async () => {
    const fake = seed();
    await reprintJobAction(JOB, "x");
    expect(dispatchJobs).toHaveBeenCalledTimes(1);
    expect(dispatchJobs).toHaveBeenCalledWith([JOB]);
    expect(row(fake)).toMatchObject({ failure_reason: null, sent_at: null });
    expect(audits(fake).map((audit) => audit.action)).not.toContain(
      "manual_reprint_triggered",
    );
  });
});

describe("cancel", () => {
  it("tells the calling kit", async () => {
    seed({ status: "queued" });
    await cancelJobAction(JOB, "x");
    expect(notifyKit).toHaveBeenCalledWith("qkit", JOB, "failed", undefined);
  });

  it("is a success when only the batch cannot be read afterwards", async () => {
    const fake = seed({ status: "queued", batch_id: "b1" });
    Object.assign(fake.client, {
      rpc: async () => ({ data: null, error: { message: "down" } }),
    });
    await expect(cancelJobAction(JOB, "x")).resolves.toEqual({
      success: true,
    });
    expect(row(fake)).toMatchObject({
      status: "failed",
      failure_reason: "cancelled",
    });
  });
});
