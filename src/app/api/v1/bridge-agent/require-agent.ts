import { NextResponse } from "next/server";
import { resolveAgent } from "@/lib/agent-auth";
import type { PrinterRow } from "@/lib/printers";

/**
 * The agent's printer, or the answer to send instead. 401 tells an agent it
 * has been unpaired, so a lookup that could not run answers 503.
 */
export async function requireAgent(
  request: Request,
): Promise<PrinterRow | Response> {
  let printer: PrinterRow | null;
  try {
    printer = await resolveAgent(request);
  } catch (err) {
    console.error("bridge-agent: token lookup failed", err);
    return NextResponse.json({ error: "Try again" }, { status: 503 });
  }
  return (
    printer ?? NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  );
}
