import { NextResponse } from "next/server";
import { resolveAgent } from "@/lib/agent-auth";
import { enforceIpLimit, AGENT_IP_LIMIT } from "@/lib/rate-limit";
import { renderJobForPrinter } from "@/lib/render-job";
import { createServiceClient } from "@/lib/supabase/server";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { ReceiptJobError } from "@/lib/receipt-job";
import type { Json } from "@/lib/types";
import { uuidSchema } from "@/lib/schemas";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * The label bytes for a job this agent has already claimed. Scoped to the
 * agent's own booth, so a token cannot be used to read another printer's
 * labels, which would leak customer names.
 */
export async function GET(request: Request, context: RouteContext) {
  const ipLimited = await enforceIpLimit(request, "agent-ip", AGENT_IP_LIMIT);
  if (ipLimited) return ipLimited;
  const printer = await resolveAgent(request);
  if (!printer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = uuidSchema.safeParse((await context.params).id);
  if (!parsed.success) {
    return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  }
  const id = parsed.data;
  const supabase = await createServiceClient();
  const { data: job, error } = await supabase
    .from("print_jobs")
    .select("id, payload, status")
    .eq("id", id)
    .eq("location_id", printer.location_id)
    .maybeSingle();

  if (error) {
    console.error("bridge-agent label: job read failed", error.message);
    return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  }
  if (!job || job.status !== "sent") {
    return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  }

  let png: Buffer;
  try {
    png = await renderJobForPrinter(job.payload as Json, printer);
  } catch (err) {
    if (!(err instanceof ReceiptJobError)) throw err;
    await updatePrintJobStatus(job.id, "failed", "driver_error", {
      locationId: printer.location_id,
      expectedStatus: "sent",
    });
    return NextResponse.json({ error: err.message }, { status: 422 });
  }
  return new Response(new Uint8Array(png), {
    status: 200,
    headers: { "content-type": "image/png", "cache-control": "no-store" },
  });
}
