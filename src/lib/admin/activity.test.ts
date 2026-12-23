import { describe, it, expect, vi, beforeEach } from "vitest";

const { calls, result, createServiceClient } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const result = { value: {} as unknown };
  const createServiceClient = vi.fn();
  return { calls, result, createServiceClient };
});
vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));

import { listActivity, parseActivityParams } from "./activity";

const builder: object = new Proxy(
  {},
  {
    get: (_target, method: string) =>
      method === "then"
        ? (resolve: (v: unknown) => void) => resolve(result.value)
        : (...args: unknown[]) => {
            calls.push([method, ...args]);
            return builder;
          },
  },
);

const NONE = { action: "", from: "", to: "" };
const row = (detail: unknown) => ({
  id: "a1",
  admin_id: "gone-admin",
  action: "printer_reset",
  target_id: null,
  detail,
  created_at: "2026-12-01T02:00:00Z",
});

beforeEach(() => {
  calls.length = 0;
  createServiceClient.mockResolvedValue({ from: () => builder });
  result.value = { data: [], count: 0, error: null };
});

describe("parseActivityParams", () => {
  it("keeps good values", () => {
    expect(
      parseActivityParams({
        action: " reset ",
        from: "2026-12-01",
        to: "2026-12-02",
        page: "3",
      }),
    ).toEqual({
      filters: { action: "reset", from: "2026-12-01", to: "2026-12-02" },
      page: 3,
    });
  });

  it("drops bad dates, pages and repeated values", () => {
    expect(
      parseActivityParams({
        action: ["a", "b"],
        from: "2026-02-31",
        to: "2026-13-01",
        page: "-4",
      }),
    ).toEqual({ filters: NONE, page: 1 });
  });
});

describe("listActivity", () => {
  it("filters by action and by whole Singapore days, newest first", async () => {
    await listActivity(
      { action: "set_%", from: "2026-12-01", to: "2026-12-02" },
      2,
    );
    expect(calls).toContainEqual(["ilike", "action", "%set\\_\\%%"]);
    expect(calls).toContainEqual([
      "gte",
      "created_at",
      "2026-11-30T16:00:00.000Z",
    ]);
    expect(calls).toContainEqual([
      "lt",
      "created_at",
      "2026-12-02T16:00:00.000Z",
    ]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(calls).toContainEqual(["range", 25, 49]);
  });

  it("matches an action typed the way the table shows it", async () => {
    await listActivity({ ...NONE, action: "Manual  reprint triggered" }, 1);
    expect(calls).toContainEqual([
      "ilike",
      "action",
      "%Manual\\_reprint\\_triggered%",
    ]);
  });

  it.each([
    [null, null],
    [{}, null],
    ["free text", "free text"],
    [[1], "[1]"],
    [
      { kit: "qkit", reason: "jammed", n: 2 },
      "Reason: jammed, kit: qkit, n: 2",
    ],
  ])("describes detail %j", async (detail, text) => {
    result.value = { data: [row(detail)], count: 1, error: null };
    expect(await listActivity(NONE, 1)).toEqual({
      status: "ok",
      total: 1,
      entries: [
        {
          id: "a1",
          actor: "gone-admin",
          action: "printer_reset",
          target: null,
          detail: text,
          createdAt: "2026-12-01T02:00:00Z",
        },
      ],
    });
  });

  it("reports a failed read as failed", async () => {
    result.value = { data: null, count: null, error: { message: "boom" } };
    expect(await listActivity(NONE, 1)).toEqual({ status: "failed" });
    createServiceClient.mockRejectedValue(new Error("no key"));
    expect(await listActivity(NONE, 1)).toEqual({ status: "failed" });
  });

  it("reports a page past the end", async () => {
    result.value = { data: null, count: null, error: { code: "PGRST103" } };
    expect(await listActivity(NONE, 9)).toEqual({ status: "past-end" });
    result.value = { data: [], count: 25, error: null };
    expect(await listActivity(NONE, 2)).toEqual({ status: "past-end" });
  });
});
