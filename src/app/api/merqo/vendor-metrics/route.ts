import { NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import { listAllUsers } from "@/lib/list-all-users";
import { bearerOk } from "@/lib/merqo-auth";
import {
  computeVendorMetrics,
  sevenDayWindowStart,
  type VendorMetricCounts,
} from "@/lib/merqo-vendor-metrics";
import type { ServiceClient } from "@/lib/ops-events";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

export const revalidate = 0;

const querySchema = z.object({ email: z.email() });

function upstreamUnavailable(message: string) {
  console.error("printkit vendor-metrics: read failed", message);
  return NextResponse.json({ error: "Upstream unavailable" }, { status: 503 });
}

// Head counts and a one-row probe keep the read inside the hub's 2 s timeout.
async function readCounts(
  supabase: ServiceClient,
  vendorId: string,
  since: string,
): Promise<{ error: string | null; counts: VendorMetricCounts }> {
  const [printers, anyJob, printed, failed] = await Promise.all([
    supabase
      .from("printers")
      // printers has two foreign keys to print_locations, so name one.
      .select(
        "id, print_locations!printers_location_id_fkey!inner(source_kit)",
        { count: "exact", head: true },
      )
      .eq("vendor_id", vendorId)
      .neq("print_locations.source_kit", BENCH_SOURCE_KIT),
    supabase
      .from("print_jobs")
      .select("id")
      .eq("vendor_id", vendorId)
      .neq("source_kit", BENCH_SOURCE_KIT)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("print_jobs")
      .select("id", { count: "exact", head: true })
      .eq("vendor_id", vendorId)
      .neq("source_kit", BENCH_SOURCE_KIT)
      .eq("status", "printed")
      .gte("printed_at", since),
    supabase
      .from("print_jobs")
      .select("id", { count: "exact", head: true })
      .eq("vendor_id", vendorId)
      .neq("source_kit", BENCH_SOURCE_KIT)
      .eq("status", "failed")
      .gte("created_at", since),
  ]);
  const error =
    printers.error ?? anyJob.error ?? printed.error ?? failed.error ?? null;
  return {
    error: error?.message ?? null,
    counts: {
      printerCount: printers.count ?? 0,
      hasJobs: Boolean(anyJob.data),
      printed7d: printed.count ?? 0,
      failed7d: failed.count ?? 0,
    },
  };
}

export async function GET(request: Request) {
  if (!bearerOk(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    email: searchParams.get("email") ?? "",
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "email required" }, { status: 400 });
  }

  const supabase = await createServiceClient();
  const usersRes = await listAllUsers(supabase);
  if (usersRes.error) return upstreamUnavailable(usersRes.error.message);

  const key = parsed.data.email.toLowerCase();
  const user = (usersRes.data?.users ?? []).find(
    (u) => u.email?.toLowerCase() === key,
  );
  if (!user) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const nowMs = Date.now();
  const { error, counts } = await readCounts(
    supabase,
    user.id,
    sevenDayWindowStart(nowMs),
  );
  if (error) return upstreamUnavailable(error);

  return NextResponse.json(computeVendorMetrics(counts, nowMs));
}
