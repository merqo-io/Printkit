import { NextResponse } from "next/server";
import { z } from "zod";
import { readBoundedJson, RequestBodyError } from "@/lib/bounded-json";
import { verifyKitAuth } from "@/lib/kit-auth";
import { readOrderStatuses } from "@/lib/kit-status";
import {
  enforceIpLimit,
  enforceKitStatusLimit,
  KIT_IP_LIMIT,
} from "@/lib/rate-limit";

// The sweep started here drains a 4G booth's queue after the response.
export const maxDuration = 300;

const sourceRefSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  // The refs go into a PostgREST `in` filter, which does not escape these.
  .regex(/^[^"\\]*$/, "source_ref cannot contain a quote or a backslash");

const bodySchema = z.object({
  vendor_id: z.uuid(),
  source_refs: z.array(sourceRefSchema).min(1).max(20),
});

export async function POST(request: Request) {
  const ipLimited = await enforceIpLimit(request, "kit-ip", KIT_IP_LIMIT);
  if (ipLimited) return ipLimited;
  const auth = await verifyKitAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const kitLimited = await enforceKitStatusLimit(auth.kitSlug);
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

  const orders = await readOrderStatuses(
    auth.kitSlug,
    parsed.data.vendor_id,
    parsed.data.source_refs,
  );
  if (!orders) {
    return NextResponse.json(
      { error: "Could not read print status." },
      { status: 503 },
    );
  }
  return NextResponse.json({ orders });
}
