import { describe, it, expect, vi, beforeEach } from "vitest";
import fixture from "@/test/fixtures/qkit-print-job.json";

type Row = Record<string, unknown>;

const VENDOR = fixture.body.vendor_id;
const LOCATION_ID = "11111111-1111-4111-8111-111111111111";
const SENT_AT = "2026-12-10T09:00:00.123456+00:00";

const state = vi.hoisted(() => ({
  jobs: [] as Row[],
  batchStatus: "queued",
}));
const jobId = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const callbackMock = vi.hoisted(() => vi.fn());
const layoutSpy = vi.hoisted(() => vi.fn());
const stickerSpy = vi.hoisted(() => vi.fn());
const design = vi.hoisted(() => ({ snapshot: null as unknown }));

function query(table: string) {
  const filters: [string, unknown][] = [];
  let patch: Row | null = null;
  const matched = () =>
    (table === "print_jobs" ? state.jobs : []).filter((row) =>
      filters.every(([k, v]) => row[k] === v),
    );
  const builder = {
    select: () => builder,
    update: (values: Row) => {
      patch = values;
      return builder;
    },
    eq: (key: string, value: unknown) => {
      filters.push([key, value]);
      return builder;
    },
    is: (key: string, value: unknown) => {
      filters.push([key, value]);
      return builder;
    },
    maybeSingle: async () => {
      if (table === "kit_api_keys")
        return {
          data: { callback_url: "https://qkit.test/cb", callback_secret: "s" },
          error: null,
        };
      if (table === "print_locations")
        return { data: { id: LOCATION_ID }, error: null };
      return { data: matched()[0] ?? null, error: null };
    },
    single: async () => {
      const row = matched()[0];
      if (row && patch) Object.assign(row, patch);
      return row
        ? { data: row, error: null }
        : { data: null, error: { message: "none" } };
    },
  };
  return builder;
}

const fakeClient = {
  from: (table: string) => query(table),
  auth: { getUser: async () => ({ data: { user: { id: VENDOR } } }) },
  rpc: async (name: string, args: Row) => {
    if (name === "check_rate_limit") return { data: true, error: null };
    if (name === "create_label_batch") {
      const labels = args.p_labels as Row[];
      labels.forEach((label, i) =>
        state.jobs.push({
          id: jobId(i + 1),
          batch_id: "batch-1",
          vendor_id: VENDOR,
          source_kit: args.p_source_kit,
          source_ref: `batch-1:label:${i + 1}`,
          payload: {
            ...(args.p_payload as Row),
            ...label,
            ...(design.snapshot
              ? { _printkit_sticker_template: design.snapshot }
              : {}),
            _printkit_label_batch: "v1",
            label_index: String(i + 1),
            label_total: String(labels.length),
          },
          location_id: args.p_location_id,
          status: "queued",
          sent_at: null,
          requeued_at: null,
          created_at: "2026-12-10T08:59:00+00:00",
          job_type: "label",
        }),
      );
      return {
        data: [{ id: "batch-1", job_ids: state.jobs.map((j) => j.id) }],
        error: null,
      };
    }
    if (name === "claim_job") {
      const job = state.jobs.find((j) => j.status === "queued");
      if (!job) return { data: [], error: null };
      Object.assign(job, { status: "sent", sent_at: SENT_AT });
      return { data: [job], error: null };
    }
    if (name === "label_batch_status") {
      state.batchStatus = state.jobs.every((j) => j.status === "printed")
        ? "printed"
        : "queued";
      return {
        data: [
          {
            source_kit: "qkit",
            source_ref: fixture.body.source_ref,
            status: state.batchStatus,
            updated_at: SENT_AT,
          },
        ],
        error: null,
      };
    }
    throw new Error(`unexpected rpc ${name}`);
  },
};

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => fakeClient,
  createServerClient: async () => fakeClient,
}));
vi.mock("@/lib/kit-auth", () => ({
  verifyKitAuth: async (request: Request) =>
    request.headers.get("authorization") === fixture.headers.authorization
      ? { kitSlug: "qkit" }
      : null,
}));
vi.mock("@/lib/vendor-entitlement", () => ({
  LABELS_NOT_ENTITLED: "labels_not_entitled",
  vendorHasLabelAccess: async () => true,
}));
vi.mock("@/lib/print-locations", () => ({
  resolveActiveLocation: async () => ({ id: LOCATION_ID, vendorId: VENDOR }),
  listActiveLocations: async () => [],
}));
vi.mock("@/lib/printers", () => ({
  getPrinterByLocation: async () => ({
    catalog_id: "niimbot-b1",
    connector: "bridge",
    label_width_mm: 40,
    label_height_mm: 60,
    location_id: LOCATION_ID,
    vendor_id: VENDOR,
  }),
}));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => ({
    supabase: fakeClient,
    user: { id: VENDOR },
  }),
  getSignedInSession: async () => ({
    status: "ok",
    supabase: fakeClient,
    user: { id: VENDOR },
  }),
}));
vi.mock("@merqo/ui/kit-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@merqo/ui/kit-api")>()),
  postKitCallback: callbackMock,
}));
vi.mock("@/lib/label-layout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/label-layout")>();
  return {
    ...actual,
    buildLabelLayout: (...args: Parameters<typeof actual.buildLabelLayout>) => {
      const layout = actual.buildLabelLayout(...args);
      layoutSpy(layout);
      return layout;
    },
  };
});

vi.mock("@/lib/render-sticker-template", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/render-sticker-template")>();
  return {
    ...actual,
    renderStickerTemplate: (
      ...args: Parameters<typeof actual.renderStickerTemplate>
    ) => {
      stickerSpy(...args);
      return actual.renderStickerTemplate(...args);
    },
  };
});

import { defaultStickerTemplate } from "@/lib/sticker-template";
import { POST } from "./route";
import { GET as getLabel } from "@/app/api/bridge/jobs/[id]/label/route";
import {
  claimBridgeJob,
  reportPrintResult,
} from "@/app/dashboard/bridge/actions";

function qkitRequest(body: unknown = fixture.body) {
  return new Request("https://printkit.test/api/v1/print-jobs", {
    method: "POST",
    headers: fixture.headers,
    body: JSON.stringify(body),
  });
}

function renderedTexts(): string[] {
  const layout = layoutSpy.mock.lastCall?.[0] as {
    elements: { text?: string }[];
  };
  return layout.elements.map((e) => e.text ?? "");
}

async function fetchLabel(jobId: string) {
  return getLabel(new Request("https://printkit.test"), {
    params: Promise.resolve({ id: jobId }),
  });
}

describe("qkit label order through the print chain (dry run, no printer)", () => {
  beforeEach(() => {
    state.jobs = [];
    state.batchStatus = "queued";
    callbackMock.mockReset().mockResolvedValue({ ok: true });
    layoutSpy.mockReset();
    stickerSpy.mockReset();
    design.snapshot = null;
  });

  it("renders from the vendor's saved design and carries the queue position", async () => {
    design.snapshot = defaultStickerTemplate;
    await POST(qkitRequest());
    const claim = await claimBridgeJob(LOCATION_ID);
    if (!claim.ok) throw new Error("claim failed");

    const label = await fetchLabel(claim.jobId);

    expect(label.status).toBe(200);
    expect(layoutSpy).not.toHaveBeenCalled();
    const [template, values] = stickerSpy.mock.lastCall as [
      typeof defaultStickerTemplate,
      Record<string, string>,
    ];
    expect(values).toMatchObject({
      order_number: "#042",
      customer_name: "Aisha",
      item_name: "Kopi",
      queue_position: "Queue #4",
    });
    const queueSlot = template.elements.find(
      (e) => e.kind === "field" && e.field === "queue_position",
    );
    expect(queueSlot).toBeDefined();
    const ticket = template.elements.find(
      (e) => e.kind === "field" && e.field === "order_number",
    );
    expect(queueSlot).toMatchObject({ fontSizeMm: 2.5 });
    expect(ticket).toMatchObject({ fontSizeMm: 9.5 });
  });

  it("route -> job -> claim -> label -> result -> kit callback", async () => {
    const created = await POST(qkitRequest());
    expect(created.status).toBe(201);
    expect(state.jobs).toHaveLength(2);
    expect(state.jobs[0].payload).toMatchObject({
      customer_name: "Aisha",
      order_number: "042",
      queue_position: 4,
      item_name: "Kopi",
    });

    for (const [index, itemName] of ["Kopi", "Teh Tarik"].entries()) {
      const claim = await claimBridgeJob(LOCATION_ID);
      if (!claim.ok) throw new Error("claim failed");
      expect(claim.jobId).toBe(jobId(index + 1));

      const label = await fetchLabel(claim.jobId);
      expect(label.status).toBe(200);
      const png = new Uint8Array(await label.arrayBuffer());
      expect(Array.from(png.slice(1, 4))).toEqual([0x50, 0x4e, 0x47]);
      const texts = renderedTexts();
      expect(texts).toContain("#042");
      expect(texts).toContain("Queue #4");
      expect(texts).toContain(itemName);

      expect(
        await reportPrintResult(claim.jobId, "printed", claim.sentAt),
      ).toEqual({ success: true });
    }

    await vi.waitFor(() => expect(callbackMock).toHaveBeenCalledTimes(1));
    expect(callbackMock.mock.calls[0][1]).toEqual({
      source_ref: fixture.body.source_ref,
      order_id: fixture.body.source_ref,
      status: "printed",
      attempt_at: "2026-12-10T09:00:00.123456Z",
    });
  });

  it("still accepts an order without queue_position and renders no queue line", async () => {
    const payload = { ...fixture.body.payload, queue_position: undefined };
    const created = await POST(qkitRequest({ ...fixture.body, payload }));
    expect(created.status).toBe(201);

    const claim = await claimBridgeJob(LOCATION_ID);
    if (!claim.ok) throw new Error("claim failed");
    await fetchLabel(claim.jobId);
    const texts = renderedTexts();
    expect(texts).toContain("#042");
    expect(texts.some((t) => t.startsWith("Queue"))).toBe(false);
  });

  it.each([0, -1, 1.5, "4", 10000])(
    "rejects queue_position %j",
    async (queue_position) => {
      const res = await POST(
        qkitRequest({
          ...fixture.body,
          payload: { ...fixture.body.payload, queue_position },
        }),
      );
      expect(res.status).toBe(400);
    },
  );

  it("rejects a label payload over 4 KB", async () => {
    const res = await POST(
      qkitRequest({
        ...fixture.body,
        payload: { ...fixture.body.payload, junk: "x".repeat(4100) },
      }),
    );
    expect(res.status).toBe(400);
  });
});
