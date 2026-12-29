import { getVendorCloudDriver } from "@/lib/connectors/vendor-cloud/drivers";
import { buildLabelLayout } from "@/lib/label-layout";
import { buildJobReceipt, ReceiptJobError } from "@/lib/receipt-job";
import { getCatalogEntry } from "@/lib/printer-catalog";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { createServiceClient } from "@/lib/supabase/server";
import type { PrinterRow } from "@/lib/printers";
import type { Json } from "@/lib/types";

/**
 * Sends a claimed job to the printer maker's cloud and records the maker's
 * own job id, which is what a later status query or callback matches on.
 * The job is already `sent` when this runs, because the claim is what
 * guarantees one send per job. Returns false only when the maker did not take
 * the job, which is what tells a drain the maker may be down.
 */
export async function sendVendorCloudJob(
  job: { id: string; payload: Json; sent_at: string | null },
  printer: PrinterRow,
): Promise<boolean> {
  if (!job.sent_at) {
    console.error("vendor-cloud: refused job without a claimed attempt");
    return true;
  }
  const conditions = {
    locationId: printer.location_id,
    expectedStatus: "sent" as const,
    sentAt: job.sent_at,
  };
  const driver = getVendorCloudDriver(printer.driver);
  if (!driver) {
    console.error("vendor-cloud: no driver built for", printer.driver);
    await updatePrintJobStatus(job.id, "failed", "driver_error", conditions);
    return true;
  }

  if (!printer.device_ref) {
    await updatePrintJobStatus(job.id, "failed", "printer_offline", conditions);
    return true;
  }

  const dpi = getCatalogEntry(printer.catalog_id)?.dpi ?? 203;
  let receipt;
  try {
    receipt = buildJobReceipt(job.payload, printer.catalog_id);
  } catch (err) {
    if (!(err instanceof ReceiptJobError)) throw err;
    console.error("vendor-cloud: receipt job refused", err.message);
    await updatePrintJobStatus(job.id, "failed", "driver_error", conditions);
    return true;
  }
  const result = await driver.send(
    printer.device_ref,
    receipt
      ? { jobId: job.id, receipt, dpi }
      : {
          jobId: job.id,
          layout: buildLabelLayout(job.payload, {
            widthMm: Number(printer.label_width_mm),
            heightMm: Number(printer.label_height_mm),
          }),
          dpi,
        },
  );

  if (!result.ok) {
    console.error("vendor-cloud: send failed", result.error);
    await updatePrintJobStatus(job.id, "failed", "driver_error", conditions);
    return result.refused === true;
  }

  await recordDriverRef(
    job.id,
    result.driverRef,
    printer.location_id,
    job.sent_at,
  );
  return true;
}

async function recordDriverRef(
  jobId: string,
  driverRef: string,
  locationId: string,
  sentAt: string,
): Promise<void> {
  const supabase = await createServiceClient();
  const { error } = await supabase
    .from("print_jobs")
    .update({ driver_ref: driverRef })
    .eq("id", jobId)
    .eq("location_id", locationId)
    .eq("status", "sent")
    .eq("sent_at", sentAt);

  if (error)
    console.error("vendor-cloud: driver_ref write failed", error.message);
}

/**
 * Asks the maker what became of jobs printkit has already sent. This is the
 * fallback for a lost callback, so it only reports a definite outcome and
 * leaves anything still pending for the sweep's own timeout to decide.
 */
export async function reconcileVendorCloudJob(
  job: { id: string; driver_ref: string | null; sent_at?: string | null },
  printer: PrinterRow,
): Promise<boolean> {
  if (!job.driver_ref) return false;
  const driver = getVendorCloudDriver(printer.driver);
  if (!driver) return false;

  const state = await driver.queryJob(job.driver_ref);
  if (state === "pending") return false;
  await updatePrintJobStatus(
    job.id,
    state,
    state === "failed" ? "driver_error" : undefined,
    {
      locationId: printer.location_id,
      expectedStatus: "sent",
      driverRef: job.driver_ref,
      sentAt: job.sent_at,
    },
  );
  return true;
}
