import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as getLabel } from "@/app/api/v1/bridge-agent/jobs/[id]/label/route";
import { POST as postResult } from "@/app/api/v1/bridge-agent/jobs/[id]/result/route";
import { GET as getNextJob } from "@/app/api/v1/bridge-agent/next-job/route";
import { POST as postPrintJobs } from "@/app/api/v1/print-jobs/route";
import { formatAttemptAt } from "@/lib/kit-callback";
import { createServiceClient } from "@/lib/supabase/server";
import { removeBooth, seedBooth, type Booth } from "./fixtures";

// `after()` needs a running Next server. Its work is queued here and run once
// the handler has answered, as the server would.
const deferred = vi.hoisted((): (() => unknown)[] => []);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => {
    deferred.push(task);
  },
}));

async function answered(response: Promise<Response>): Promise<Response> {
  const result = await response;
  for (let task = deferred.shift(); task; task = deferred.shift()) await task();
  return result;
}

const LABELS = [
  { item_name: "Flat white", item_options: "Oat milk" },
  { item_name: "Long black" },
  { item_name: "Iced matcha", item_options: "Less ice" },
];
const PNG_SIGNATURE = "89504e470d0a1a0a";

type Callback = { authorization: string | null; method: string; body: unknown };

describe("print chain against a local Supabase", () => {
  const seeded: Partial<Booth> = {};
  const callbacks: Callback[] = [];
  let booth: Booth;

  beforeAll(async () => {
    booth = await seedBooth(seeded);
    // Only the kit's callback is faked; every Supabase request goes through.
    const realFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url !== booth.callbackUrl) return realFetch(input, init);
        const request = new Request(input, init);
        callbacks.push({
          authorization: request.headers.get("authorization"),
          method: request.method,
          body: await request.json(),
        });
        return new Response(null, { status: 200 });
      },
    );
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await removeBooth(seeded);
  });

  function submit(sourceRef: string): Promise<Response> {
    return answered(
      postPrintJobs(
        new Request("http://localhost/api/v1/print-jobs", {
          method: "POST",
          headers: {
            authorization: `Bearer ${booth.kitSlug}:${booth.kitSecret}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            vendor_id: booth.vendorId,
            source_ref: sourceRef,
            location_ref: booth.locationRef,
            job_type: "label_batch",
            payload: { order_number: "42", customer_name: "Sam" },
            labels: LABELS,
          }),
        }),
      ),
    );
  }

  function agentRequest(path: string, body?: unknown): Request {
    return new Request(`http://localhost/api/v1/bridge-agent/${path}`, {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${booth.agentToken}` },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  /** The vendor's jobs in label order, as the database holds them. */
  async function readJobs() {
    const supabase = await createServiceClient();
    const { data, error } = await supabase
      .from("print_jobs")
      .select("id, status, payload, batch_id, sent_at, printed_at")
      .eq("vendor_id", booth.vendorId);
    expect(error).toBeNull();
    return (data ?? [])
      .map((job) => ({
        ...job,
        payload: job.payload as { label_index: string; item_name: string },
      }))
      .sort(
        (a, b) => Number(a.payload.label_index) - Number(b.payload.label_index),
      );
  }

  const statuses = async () => (await readJobs()).map((job) => job.status);

  it("takes a label batch from intake to the kit callback", async () => {
    const sourceRef = `order-${booth.kitSlug}`;
    const created = await submit(sourceRef);
    expect(created.status).toBe(201);
    const { id: batchId } = (await created.json()) as { id: string };

    const jobs = await readJobs();
    expect(jobs.map((job) => job.payload.item_name)).toEqual(
      LABELS.map((label) => label.item_name),
    );
    expect(jobs.map((job) => job.batch_id)).toEqual(LABELS.map(() => batchId));
    expect(await statuses()).toEqual(["queued", "queued", "queued"]);

    for (const [index, job] of jobs.entries()) {
      const next = await answered(getNextJob(agentRequest("next-job")));
      expect(next.status).toBe(200);
      const claim = (await next.json()) as { job_id: string; sent_at: string };
      expect(claim.job_id).toBe(job.id);
      expect((await statuses())[index]).toBe("sent");

      const context = { params: Promise.resolve({ id: claim.job_id }) };
      const label = await answered(
        getLabel(agentRequest(`jobs/${claim.job_id}/label`), context),
      );
      expect(label.status).toBe(200);
      expect(label.headers.get("content-type")).toBe("image/png");
      const png = Buffer.from(await label.arrayBuffer());
      expect(png.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
      expect(png.length).toBeGreaterThan(PNG_SIGNATURE.length);

      // The kit hears about the batch, so nothing until the last label.
      expect(callbacks).toHaveLength(0);
      const reported = await answered(
        postResult(
          agentRequest(`jobs/${claim.job_id}/result`, {
            result: "printed",
            sent_at: claim.sent_at,
          }),
          context,
        ),
      );
      expect(reported.status).toBe(200);
      expect((await statuses())[index]).toBe("printed");
    }

    const empty = await answered(getNextJob(agentRequest("next-job")));
    expect(empty.status).toBe(204);
    const printed = await readJobs();
    expect(printed.map((job) => job.status)).toEqual([
      "printed",
      "printed",
      "printed",
    ]);
    expect(printed.every((job) => job.sent_at && job.printed_at)).toBe(true);

    const supabase = await createServiceClient();
    const { data: batch } = await supabase
      .from("print_batches")
      .select("status, updated_at")
      .eq("id", batchId)
      .single();
    expect(batch?.status).toBe("printed");
    const expected: Callback = {
      authorization: `Bearer ${booth.callbackSecret}`,
      method: "POST",
      body: {
        source_ref: sourceRef,
        order_id: sourceRef,
        status: "printed",
        attempt_at: formatAttemptAt(batch?.updated_at ?? ""),
      },
    };
    expect(callbacks).toEqual([expected]);

    const repeated = await submit(sourceRef);
    expect(repeated.status).toBe(201);
    expect(await repeated.json()).toEqual({ id: batchId });
    expect((await readJobs()).map((job) => job.id)).toEqual(
      jobs.map((job) => job.id),
    );
    expect(await statuses()).toEqual(["printed", "printed", "printed"]);
    // A repeat also re-sends a callback the kit may have lost: the same
    // attempt, which the receiver ignores if it already has it.
    expect(callbacks).toEqual([expected, expected]);
  });
});
