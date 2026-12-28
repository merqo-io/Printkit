import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeDb, type Row } from "./fake-db.test-support";

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import { getOverview } from "./overview";
import { listOfflinePrinters, listSupportLabels } from "./support";
import { supportHref, supportView } from "./support-views";

const NOW = new Date("2026-12-26T12:00:00Z");
const ago = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60_000).toISOString();

const job = (id: string, fields: Row): Row => ({
  id,
  vendor_id: "v1",
  source_kit: "qkit",
  status: "queued",
  failure_reason: null,
  location_id: "l1",
  created_at: ago(5),
  requeued_at: null,
  sent_at: null,
  print_locations: { label: "Front" },
  ...fields,
});
// The order number is the only thing Support may read from a payload.
const ORDER_PATH = "order_number:payload->order_number";
const fromPayload = (selects: string[]) =>
  selects.flatMap((select) =>
    select
      .split(/[,()]/)
      .map((column) => column.trim())
      .filter((column) => column.includes("payload") || column.includes("*")),
  );

const failed = (id: string, fields: Row = {}) =>
  job(id, { status: "failed", failure_reason: "expired", ...fields });
const unrouted = (id: string, fields: Row = {}) =>
  job(id, { location_id: null, print_locations: null, ...fields });

const JOBS = [
  failed("f1", { created_at: ago(20) }),
  failed("f2", { created_at: ago(10), vendor_id: "v2" }),
  failed("f3", { created_at: ago(10) }),
  failed("f-old", { created_at: ago(25 * 60) }),
  failed("f-cancelled", { failure_reason: "cancelled" }),
  failed("f-bench", { source_kit: "printkit-bench" }),
  failed("f-test", { source_kit: "printkit-test" }),
  job("s1", { status: "sent", sent_at: ago(60), created_at: ago(61) }),
  job("s-bench", {
    status: "sent",
    sent_at: ago(60),
    source_kit: "printkit-bench",
  }),
  unrouted("u1", { vendor_id: "v2" }),
  unrouted("u-test", { source_kit: "printkit-test" }),
];

const printer = (id: string, fields: Row): Row => ({
  id,
  vendor_id: "v1",
  display_name: id,
  catalog_id: "x",
  last_seen_at: null,
  print_locations: { source_kit: "qkit", label: "Front" },
  ...fields,
});
const PRINTERS = [
  printer("p-recent", { last_seen_at: ago(60) }),
  printer("p-long", { last_seen_at: ago(600), vendor_id: "v2" }),
  printer("p-never", {}),
  printer("p-online", { last_seen_at: ago(0) }),
  printer("p-virtual", { catalog_id: "virtual" }),
  printer("p-bench", {
    print_locations: { source_kit: "printkit-bench", label: "Desk" },
  }),
];

const getUserById = vi.fn();

function use(
  tables: Record<string, Row[]> = { print_jobs: JOBS, printers: PRINTERS },
  failures: Record<string, { message: string }> = {},
) {
  const db = fakeDb(structuredClone(tables), failures);
  createServiceClient.mockResolvedValue({
    ...db.client,
    auth: { admin: { getUserById } },
  });
  return db;
}

const ids = (result: { rows: { id: string }[] }) =>
  result.rows.map((r) => r.id);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  getUserById.mockImplementation(async (id: string) => ({
    data: { user: { email: `${id}@example.test` } },
    error: null,
  }));
});

describe("listSupportLabels", () => {
  it.each([
    ["failed", ["f3", "f2", "f1"]],
    ["stuck", ["s1"]],
    ["unrouted", ["u1"]],
  ] as const)(
    "lists %s labels newest first, without bench or test jobs",
    async (view, expected) => {
      const db = use();
      const result = await listSupportLabels(view, { page: 1 }, NOW);
      expect(ids(result)).toEqual(expected);
      expect(result.total).toBe(expected.length);
      expect(fromPayload(db.selects)).toEqual([ORDER_PATH]);
    },
  );

  it.each([
    ["a number", { order_number: "001" }, "#001"],
    ["a number with its own #", { order_number: " #042 " }, "#042"],
    ["a blank number", { order_number: "   " }, null],
    ["a lone #", { order_number: "#" }, null],
    ["no number", { customer_name: "Ada" }, null],
    ["a purged payload", {}, null],
    ["a number that is not text", { order_number: 7 }, null],
    ["a boolean", { order_number: true }, null],
    ["an array", { order_number: ["Ada"] }, null],
    ["an object", { order_number: { customer_name: "Ada" } }, null],
    ["only a zero-width space", { order_number: "\u200B" }, null],
    ["a bidi override", { order_number: "\u202E001" }, "#001"],
    ["control characters", { order_number: "\u00000\u000701" }, "#001"],
    ["a zero-width space before #", { order_number: "\u200B#001" }, "#001"],
    ["a long number", { order_number: "9".repeat(60) }, `#${"9".repeat(40)}`],
  ])("reads the order from %s", async (_name, payload, order) => {
    use({ print_jobs: [failed("f1", { payload })] });
    const { rows } = await listSupportLabels("failed", { page: 1 }, NOW);
    expect(rows[0].order).toBe(order);
    expect(rows[0]).not.toHaveProperty("order_number");
  });

  it("selects nothing else from the payload past the end", async () => {
    const db = use();
    await listSupportLabels("failed", { page: 3 }, NOW);
    expect(fromPayload(db.selects)).toEqual([ORDER_PATH, ORDER_PATH]);
  });

  it("names the vendor and the booth of each row", async () => {
    use();
    const { rows } = await listSupportLabels("unrouted", { page: 1 }, NOW);
    expect(rows[0]).toMatchObject({
      vendor: { id: "v2", name: "v2@example.test" },
      booth: null,
    });
  });

  it("shows the id when the email cannot be read", async () => {
    use();
    getUserById.mockResolvedValue({ data: null, error: { message: "boom" } });
    const { rows } = await listSupportLabels("unrouted", { page: 1 }, NOW);
    expect(rows[0].vendor).toEqual({ id: "v2", name: "v2" });
  });

  it("narrows to one vendor", async () => {
    use();
    const result = await listSupportLabels(
      "failed",
      { vendor: "v2", page: 1 },
      NOW,
    );
    expect(ids(result)).toEqual(["f2"]);
    expect(result.total).toBe(1);
  });

  it("pages with the total, and gives the total past the end", async () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      failed(`j${String(i).padStart(2, "0")}`),
    );
    use({ print_jobs: many });
    const second = await listSupportLabels("failed", { page: 2 }, NOW);
    expect(ids(second)).toEqual(["j04", "j03", "j02", "j01", "j00"]);
    expect(second.total).toBe(30);
    expect(getUserById).toHaveBeenCalledTimes(1);
    expect(await listSupportLabels("failed", { page: 3 }, NOW)).toEqual({
      rows: [],
      total: 30,
    });
  });

  it("throws when the read fails", async () => {
    use({ print_jobs: JOBS }, { "print_jobs.select": { message: "boom" } });
    await expect(listSupportLabels("failed", { page: 1 }, NOW)).rejects.toThrow(
      "boom",
    );
  });
});

describe("listOfflinePrinters", () => {
  it("lists never seen first, then longest offline", async () => {
    const db = use();
    const result = await listOfflinePrinters({ page: 1 }, NOW);
    expect(ids(result)).toEqual(["p-never", "p-long", "p-recent"]);
    expect(result.total).toBe(3);
    expect(result.rows[1]).toMatchObject({
      vendor: { id: "v2", name: "v2@example.test" },
      booth: "Front",
    });
    expect(db.selects.join()).not.toContain("payload");
  });

  it("narrows to one vendor", async () => {
    use();
    const result = await listOfflinePrinters({ vendor: "v2", page: 1 }, NOW);
    expect(ids(result)).toEqual(["p-long"]);
  });

  it("pages with the total", async () => {
    use({
      printers: Array.from({ length: 30 }, (_, i) =>
        printer(`p${String(i).padStart(2, "0")}`, {}),
      ),
    });
    const second = await listOfflinePrinters({ page: 2 }, NOW);
    expect(second.rows).toHaveLength(5);
    expect(second.total).toBe(30);
  });

  it("throws when the read fails", async () => {
    use({}, { "printers.select": { message: "boom" } });
    await expect(listOfflinePrinters({ page: 1 }, NOW)).rejects.toMatchObject({
      message: "boom",
    });
  });
});

it("lists as many rows as Overview counts", async () => {
  use();
  const overview = await getOverview(NOW);
  const total = async (view: "failed" | "stuck" | "unrouted") =>
    (await listSupportLabels(view, { page: 1 }, NOW)).total;
  expect(overview).toMatchObject({
    failed: await total("failed"),
    stuck: await total("stuck"),
    unrouted: await total("unrouted"),
  });
  expect(overview.printers?.offline).toBe(
    (await listOfflinePrinters({ page: 1 }, NOW)).total,
  );
});

describe("support view addresses", () => {
  it("falls back to failed for an unknown view", () => {
    expect(supportView("nope")).toBe("failed");
    expect(supportView(["stuck"])).toBe("failed");
    expect(supportView("offline")).toBe("offline");
  });

  it("carries the vendor and any later page", () => {
    expect(supportHref("stuck", { vendor: "v1", page: 2 })).toBe(
      "/admin/support?view=stuck&vendor=v1&page=2",
    );
    expect(supportHref("failed")).toBe("/admin/support?view=failed");
  });
});
