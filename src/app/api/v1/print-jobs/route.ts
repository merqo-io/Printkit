import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyKitAuth } from "@/lib/kit-auth";
import { createPrintJob } from "@/lib/print-jobs";
import { RECEIPT_REF_SUFFIX_MAX } from "@/lib/receipt-job";
import { labelBatchSchema } from "@/lib/label-batch";
import { readBoundedJson, RequestBodyError } from "@/lib/bounded-json";
import {
  enforceIpLimit,
  enforceKitLimit,
  KIT_IP_LIMIT,
} from "@/lib/rate-limit";

// A sweep or dispatch started here drains a 4G booth's queue after the response.
export const maxDuration = 300;

const SOURCE_REF_MAX = 128;
// Receipts carry up to 100 items; label payloads are a few fields.
const LABEL_PAYLOAD_MAX_BYTES = 4096;

const bodySchema = z
  .object({
    vendor_id: z.uuid(),
    payload: z.looseObject({
      // Open orders ahead at creation plus one; printed on the label.
      queue_position: z.number().int().min(1).max(9999).optional(),
    }),
    source_ref: z.string().trim().min(1).max(SOURCE_REF_MAX),
    location_ref: z.string().trim().max(128).optional(),
    // Mirrors the DB check on print_jobs.job_type plus the API-only
    // label_batch mode; a new job type widens both together.
    job_type: z.enum(["label", "label_batch", "receipt"]).optional(),
    labels: labelBatchSchema.optional(),
  })
  .refine(
    (body) => (body.job_type === "label_batch") === (body.labels !== undefined),
    {
      message: "label_batch requires labels and labels require label_batch",
    },
  )
  .refine(
    (body) =>
      body.job_type === "receipt" ||
      new TextEncoder().encode(JSON.stringify(body.payload)).length <=
        LABEL_PAYLOAD_MAX_BYTES,
    { message: "payload is too large" },
  )
  .refine(
    (body) =>
      body.job_type !== "receipt" ||
      body.source_ref.length <= SOURCE_REF_MAX - RECEIPT_REF_SUFFIX_MAX,
    {
      message: `receipt source_ref must be at most ${SOURCE_REF_MAX - RECEIPT_REF_SUFFIX_MAX} characters`,
    },
  );

export async function POST(request: Request) {
  const ipLimited = await enforceIpLimit(request, "kit-ip", KIT_IP_LIMIT);
  if (ipLimited) return ipLimited;
  const auth = await verifyKitAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const kitLimited = await enforceKitLimit(auth.kitSlug);
  if (kitLimited) return kitLimited;

  let json: unknown;
  try {
    json = await readBoundedJson(request, 64 * 1024);
  } catch (error) {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: error instanceof RequestBodyError ? error.status : 400 },
    );
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }

  const result = await createPrintJob({
    vendorId: parsed.data.vendor_id,
    payload: parsed.data.payload,
    sourceKit: auth.kitSlug,
    sourceRef: parsed.data.source_ref,
    locationRef: parsed.data.location_ref,
    jobType: parsed.data.job_type,
    ...(parsed.data.labels ? { labels: parsed.data.labels } : {}),
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }
  if (result.jobIds) {
    return NextResponse.json(
      { id: result.id, jobs: result.jobIds },
      { status: result.replayed ? 200 : 201 },
    );
  }
  return NextResponse.json({ id: result.id }, { status: 201 });
}
