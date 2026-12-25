import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeDb, type Row } from "@/lib/admin/fake-db.test-support";

const { db, dispatchJob, dispatchJobs } = vi.hoisted(() => ({
  db: { current: null as unknown },
  dispatchJob: vi.fn(),
  dispatchJobs: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => db.current,
}));
vi.mock("@/lib/job-dispatch", () => ({ dispatchJob, dispatchJobs }));
vi.mock("@/lib/test-print-payload", () => ({
  buildTestPrintPayload: async () => ({ payload: {}, designIgnored: true }),
}));

import {
  readTestPrinter,
  sendTestLabelJob,
  sendTestReceiptJobs,
  testCooldownRefusal,
} from "./test-print-send";

const printer = {
  id: "p",
  display_name: "Counter",
  last_seen_at: null,
  catalog_id: "virtual",
};

let tables: Record<string, Row[]>;
let service: never;

function seed(rows: Record<string, Row[]> = {}) {
  const fake = fakeDb({ print_jobs: [], printers: [], ...rows });
  db.current = fake.client;
  service = fake.client as never;
  tables = fake.tables;
}

const send = () => ({
  service,
  vendorId: "v1",
  locationId: "booth",
  sourceKit: "printkit-bench",
  printer,
});

describe("test print sends", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    seed();
  });

  it("reads only the printer of that vendor's booth", async () => {
    seed({
      printers: [{ ...printer, vendor_id: "v1", location_id: "booth" }],
    });
    await expect(
      readTestPrinter(service, "v1", "booth", "label"),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      readTestPrinter(service, "v2", "booth", "label"),
    ).resolves.toEqual({
      ok: false,
      error: "That booth has no printer to test.",
    });
  });

  it("cools down on recent jobs of the same source kit only", async () => {
    seed({
      print_jobs: [
        {
          id: "j",
          vendor_id: "v1",
          location_id: "booth",
          source_kit: "printkit-test",
          created_at: new Date().toISOString(),
        },
      ],
    });
    await expect(
      testCooldownRefusal(
        service,
        { vendorId: "v1", locationId: "booth", sourceKit: "printkit-bench" },
        "label",
      ),
    ).resolves.toBeNull();
    await expect(
      testCooldownRefusal(
        service,
        { vendorId: "v1", locationId: "booth", sourceKit: "printkit-test" },
        "label",
      ),
    ).resolves.toMatchObject({ ok: false });
  });

  it("queues a label under the caller's source kit and dispatches it", async () => {
    await expect(sendTestLabelJob(send())).resolves.toMatchObject({
      ok: true,
      offline: true,
      designIgnored: true,
    });
    expect(tables.print_jobs).toMatchObject([
      { job_type: "label", source_kit: "printkit-bench" },
    ]);
    expect(dispatchJob).toHaveBeenCalledWith(tables.print_jobs[0].id);
  });

  it("still succeeds when dispatch throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    dispatchJob.mockRejectedValue(new Error("boom"));
    await expect(sendTestLabelJob(send())).resolves.toMatchObject({ ok: true });
  });

  it("queues the customer and kitchen copies", async () => {
    await expect(sendTestReceiptJobs(send())).resolves.toMatchObject({
      ok: true,
    });
    expect(tables.print_jobs).toHaveLength(2);
    expect(dispatchJobs).toHaveBeenCalled();
  });
});
