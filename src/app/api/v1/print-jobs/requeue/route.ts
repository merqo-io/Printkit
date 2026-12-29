import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyKitAuth } from "@/lib/kit-auth";
import { requeueOrder } from "@/lib/requeue";
import { readBoundedJson, RequestBodyError } from "@/lib/bounded-json";
import {
  enforceIpLimit,
  enforceKitLimit,
  KIT_IP_LIMIT,
  RATE_WINDOW_SECONDS,
  rateLimit,
  tooManyRequests,
} from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/server";

// A dispatch started here drains a 4G booth's queue after the response.
export const maxDuration = 300;

// Per order: a kit's button can be tapped again and again.
const ORDER_LIMIT = 6;

const bodySchema = z.object({
  vendor_id: z.uuid(),
  // Receipt refs are matched with an `in` filter, whose list syntax these break.
  source_ref: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[^"\\]*$/, "source_ref must not contain quotes or backslashes"),
  location_ref: z.string().trim().max(128).optional(),
});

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
    json = await readBoundedJson(request, 4 * 1024);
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

  const allowed = await rateLimit(
    await createServiceClient(),
    `requeue:${auth.kitSlug}:${parsed.data.source_ref}`,
    ORDER_LIMIT,
    RATE_WINDOW_SECONDS,
  );
  if (!allowed) return tooManyRequests();

  const result = await requeueOrder({
    vendorId: parsed.data.vendor_id,
    sourceKit: auth.kitSlug,
    sourceRef: parsed.data.source_ref,
    locationRef: parsed.data.location_ref,
  });
  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
      },
      { status: result.status },
    );
  }
  return NextResponse.json({
    id: result.id,
    status: result.status,
    requeued: result.requeued,
    attempt_at: result.attemptAt,
  });
}
