import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { getPrinterByLocation } from "@/lib/printers";
import { renderJobForPrinter } from "@/lib/render-job";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { ReceiptJobError } from "@/lib/receipt-job";
import type { Json } from "@/lib/types";
import { uuidSchema } from "@/lib/schemas";

type RouteContext = { params: Promise<{ id: string }> };

const notFound = () =>
  NextResponse.json({ error: "Unknown job" }, { status: 404 });

/**
 * The label a bridge device prints. The bridge draws nothing itself, so
 * every connector prints the identical label. The read uses the vendor's
 * own session client, which means print_jobs' RLS policy decides whose job
 * this is rather than a filter written here.
 */
export async function GET(_request: Request, context: RouteContext) {
  const parsed = uuidSchema.safeParse((await context.params).id);
  if (!parsed.success) return notFound();
  const id = parsed.data;
  const supabase = await createServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: job, error } = await supabase
    .from("print_jobs")
    .select("id, payload, location_id, status")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("bridge label: job read failed", error.message);
    return NextResponse.json({ error: "Try again" }, { status: 503 });
  }
  if (!job?.location_id) return notFound();
  // Only a claimed job is printable. One already settled, for instance by an
  // attempt whose answer was lost, must not be drawn or written again.
  if (job.status !== "sent") {
    return NextResponse.json(
      { error: "This job is not waiting to print" },
      { status: 422 },
    );
  }

  const printer = await getPrinterByLocation(job.location_id);
  if (!printer) {
    console.error("bridge label: booth has no printer", job.id);
    await updatePrintJobStatus(job.id, "failed", "driver_error", {
      expectedStatus: "sent",
    });
    return NextResponse.json(
      { error: "This booth has no printer set up" },
      { status: 422 },
    );
  }

  let png: Buffer;
  try {
    png = await renderJobForPrinter(job.payload as Json, printer);
  } catch (err) {
    console.error("bridge label: render failed", job.id, err);
    await updatePrintJobStatus(job.id, "failed", "driver_error", {
      expectedStatus: "sent",
    });
    // Never a 5xx once the job is marked failed: a retry that rendered would
    // print a label recorded as failed.
    // Only ReceiptJobError text is written for vendors; other errors may carry internals.
    const message =
      err instanceof ReceiptJobError ? err.message : "Could not draw the label";
    return NextResponse.json({ error: message }, { status: 422 });
  }

  return new Response(new Uint8Array(png), {
    status: 200,
    headers: { "content-type": "image/png", "cache-control": "no-store" },
  });
}
