import { NextResponse } from "next/server";
import { requireAgent } from "@/app/api/v1/bridge-agent/require-agent";
import { enforceIpLimit, AGENT_IP_LIMIT } from "@/lib/rate-limit";
import { claimJob, sweepLocation } from "@/lib/job-dispatch";
import { touchPrinterSeen } from "@/lib/printers";

// A sweep or dispatch started here drains a 4G booth's queue after the response.
export const maxDuration = 300;

/**
 * The agent's poll. One request does everything a pull needs: it proves the
 * agent, runs the booth's lazy sweep, records the printer as alive, and
 * claims at most one job. 204 means there is nothing to print, which is the
 * normal answer most of the time.
 */
export async function GET(request: Request) {
  const ipLimited = await enforceIpLimit(request, "agent-ip", AGENT_IP_LIMIT);
  if (ipLimited) return ipLimited;
  const printer = await requireAgent(request);
  if (printer instanceof Response) return printer;

  await sweepLocation(printer.location_id);
  await touchPrinterSeen(printer);

  const job = await claimJob(printer.location_id);
  if (!job) return new Response(null, { status: 204 });

  if (!job.sent_at)
    return NextResponse.json(
      { error: "Invalid print attempt" },
      { status: 503 },
    );
  return NextResponse.json({ job_id: job.id, sent_at: job.sent_at });
}
