import { toast } from "sonner";
import type { NiimbotBluetoothClient } from "@mmote/niimbluelib";
import { printLabel } from "@/lib/niimbot-print";
import { fetchLabelCanvas, LabelError } from "@/lib/label-image";
import { claimBridgeJob, type ClaimBridgeJobResult } from "./actions";
import { checkSession } from "./bridge-helpers";
import type { DryRunLabel, PauseCause } from "./bridge-context";

export const DRY_RUN = "dry-run";

// Claims only with a session known to be good. A claim that throws says
// nothing about the job.
export async function tryClaim(
  locationId: string,
): Promise<ClaimBridgeJobResult | "signed-out" | "failed"> {
  const session = await checkSession();
  if (session !== "ok")
    return session === "signed-out" ? "signed-out" : "failed";
  try {
    return await claimBridgeJob(locationId);
  } catch (err) {
    console.error("Claim failed", err);
    return "failed";
  }
}

const FAILURE_TOAST: Record<PauseCause, string> = {
  printer: "Print failed. Check the printer and try again.",
  download: "Could not download the label. Check the internet connection.",
  draw: "Could not draw the label.",
};

// Draws one claimed job and sends it on. A failure answers with its cause; null
// means the connection it was for went away before printing started.
export async function printClaimed(
  client: NiimbotBluetoothClient | typeof DRY_RUN,
  jobId: string,
  isCurrent: () => boolean,
  preview: (entry: DryRunLabel) => void,
): Promise<"printed" | PauseCause | null> {
  try {
    const canvas = await fetchLabelCanvas(jobId);
    if (!isCurrent()) return null;
    if (client === DRY_RUN) {
      preview({ jobId, url: canvas.toDataURL("image/png") });
    } else {
      await printLabel(client, canvas);
    }
    return "printed";
  } catch (err) {
    console.error("Print failed", err);
    const cause = err instanceof LabelError ? err.kind : "printer";
    toast.error(FAILURE_TOAST[cause]);
    return cause;
  }
}
