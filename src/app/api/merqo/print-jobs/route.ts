import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import { listAllUsers } from "@/lib/list-all-users";
import { bearerOk } from "@/lib/merqo-auth";
import { PRINT_JOB_STATUSES, readPrintJobs } from "@/lib/merqo-print-jobs";

export const revalidate = 0;

const querySchema = z.object({
  status: z.enum(PRINT_JOB_STATUSES).optional(),
  email: z.email().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

function upstreamUnavailable(message: string) {
  console.error("printkit print-jobs: read failed", message);
  return NextResponse.json({ error: "Upstream unavailable" }, { status: 503 });
}

export async function GET(request: Request) {
  if (!bearerOk(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    status: searchParams.get("status") ?? undefined,
    email: searchParams.get("email") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
  }

  const supabase = await createServiceClient();
  const usersRes = await listAllUsers(supabase);
  if (usersRes.error) return upstreamUnavailable(usersRes.error.message);
  const users = usersRes.data?.users ?? [];

  let vendorId: string | undefined;
  if (parsed.data.email) {
    const key = parsed.data.email.toLowerCase();
    const user = users.find((u) => u.email?.toLowerCase() === key);
    if (!user) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    vendorId = user.id;
  }

  const nowMs = Date.now();
  const result = await readPrintJobs(supabase, {
    users,
    vendorId,
    status: parsed.data.status,
    limit: parsed.data.limit,
    nowMs,
  });
  if (result.error !== null) return upstreamUnavailable(result.error);

  return NextResponse.json({
    jobs: result.jobs,
    counts: result.counts,
    generatedAt: new Date(nowMs).toISOString(),
  });
}
