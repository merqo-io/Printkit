import { NextResponse } from "next/server";
import { z } from "zod";
import { printAttemptSchema } from "@/lib/print-attempt";
import { requireAgent } from "@/app/api/v1/bridge-agent/require-agent";
import { enforceIpLimit, AGENT_IP_LIMIT } from "@/lib/rate-limit";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { readBoundedJson, RequestBodyError } from "@/lib/bounded-json";
import { createServiceClient } from "@/lib/supabase/server";

type RouteContext = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  result: z.enum(["printed", "failed"]),
  sent_at: printAttemptSchema,
});

/**
 * What the agent saw. Scoped to the agent's own booth, so an agent cannot
 * report an outcome for another printer's job and, through the kit
 * callback, tell a different vendor their label printed.
 */
export async function POST(request: Request, context: RouteContext) {
  const ipLimited = await enforceIpLimit(request, "agent-ip", AGENT_IP_LIMIT);
  if (ipLimited) return ipLimited;
  const printer = await requireAgent(request);
  if (printer instanceof Response) return printer;

  let json: unknown;
  try {
    json = await readBoundedJson(request, 4 * 1024);
  } catch (error) {
    const status = error instanceof RequestBodyError ? error.status : 400;
    return NextResponse.json({ error: "Invalid request" }, { status });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { id } = await context.params;
  const supabase = await createServiceClient();
  const { data: job, error } = await supabase
    .from("print_jobs")
    .select("id, status, sent_at")
    .eq("id", id)
    .eq("location_id", printer.location_id)
    .eq("sent_at", parsed.data.sent_at)
    .maybeSingle();

  // A 404 would make the agent drop the report and invite a reprint.
  if (error) {
    console.error("bridge-agent result: job read failed", error.message);
    return NextResponse.json({ error: "Try again" }, { status: 503 });
  }
  if (!job) {
    return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  }

  if (job.status === parsed.data.result) return NextResponse.json({ ok: true });
  if (job.status !== "sent")
    return NextResponse.json(
      { error: "Print attempt is no longer pending" },
      { status: 409 },
    );

  const result = await updatePrintJobStatus(
    id,
    parsed.data.result,
    parsed.data.result === "failed" ? "device_reported_error" : undefined,
    {
      locationId: printer.location_id,
      expectedStatus: "sent",
      sentAt: parsed.data.sent_at,
    },
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
