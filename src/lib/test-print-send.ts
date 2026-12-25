import { dispatchJob, dispatchJobs } from "@/lib/job-dispatch";
import { insertReceiptPair } from "@/lib/print-jobs";
import { printerState } from "@/lib/printers";
import { parseReceiptPayload } from "@/lib/receipt-payload";
import type { createServiceClient } from "@/lib/supabase/server";
import { buildTestPrintPayload } from "@/lib/test-print-payload";

type Service = Awaited<ReturnType<typeof createServiceClient>>;
export type TestKind = "label" | "receipt";
export type TestRefusal = {
  ok: false;
  error: string;
  retryAfterSeconds?: number;
};
export type TestPrinter = {
  id: string;
  display_name: string;
  last_seen_at: string | null;
  catalog_id: string;
};
type Send = {
  service: Service;
  vendorId: string;
  locationId: string;
  sourceKit: string;
  printer: TestPrinter;
};

// Short enough that a demo re-print is not blocked, long enough that a double
// click cannot queue a stack of labels.
const TEST_PRINT_COOLDOWN_MS = 15_000;

const SAMPLE_RECEIPT_ITEMS = [
  {
    name: "鸡饭 Chicken rice",
    qty: 2,
    options: "No cucumber, extra chilli",
    price: 7,
  },
  {
    name: "Iced lemon tea with less sugar and extra lemon slices",
    qty: 1,
    price: 3.5,
  },
];

const failed = (kind: TestKind): TestRefusal => ({
  ok: false,
  error: `Could not send the test ${kind}.`,
});

const isOffline = (printer: TestPrinter) =>
  printerState(printer.last_seen_at, new Date(), printer.catalog_id) !==
  "online";

// Nothing here checks who may send or whether they have paid: the caller decides.

export async function readTestPrinter(
  service: Service,
  vendorId: string,
  locationId: string,
  kind: TestKind,
): Promise<{ ok: true; printer: TestPrinter } | TestRefusal> {
  const { data, error } = await service
    .from("printers")
    .select("id, display_name, last_seen_at, catalog_id")
    .eq("location_id", locationId)
    .eq("vendor_id", vendorId)
    .maybeSingle();
  if (error) {
    console.error("readTestPrinter failed", error.message);
    return failed(kind);
  }
  return data
    ? { ok: true, printer: data }
    : { ok: false, error: "That booth has no printer to test." };
}

/** One cooldown for test labels and test receipts, so alternating buttons cannot queue a stack. Refuses a second test send inside the cooldown, or when it cannot be checked. */
export async function testCooldownRefusal(
  service: Service,
  booth: { vendorId: string; locationId: string; sourceKit: string },
  kind: TestKind,
): Promise<TestRefusal | null> {
  const since = new Date(Date.now() - TEST_PRINT_COOLDOWN_MS).toISOString();
  const { data: recent, error } = await service
    .from("print_jobs")
    .select("id, created_at")
    .eq("vendor_id", booth.vendorId)
    .eq("location_id", booth.locationId)
    .eq("source_kit", booth.sourceKit)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) {
    console.error("testCooldownRefusal: recent read failed", error.message);
    return failed(kind);
  }
  if (!recent || recent.length === 0) return null;
  const sentAt = recent[0].created_at
    ? new Date(recent[0].created_at).getTime()
    : Date.now();
  const retryAfterSeconds = Math.min(
    TEST_PRINT_COOLDOWN_MS / 1000,
    Math.max(
      1,
      Math.ceil((sentAt + TEST_PRINT_COOLDOWN_MS - Date.now()) / 1000),
    ),
  );
  return {
    ok: false,
    error: `A test ${kind} was just sent. Try again in ${retryAfterSeconds}s.`,
    retryAfterSeconds,
  };
}

export async function sendTestLabelJob({
  service,
  vendorId,
  locationId,
  sourceKit,
  printer,
}: Send): Promise<
  | { ok: true; jobId: string; offline: boolean; designIgnored: boolean }
  | TestRefusal
> {
  const { payload, designIgnored } = await buildTestPrintPayload(
    service,
    vendorId,
    locationId,
    printer.display_name,
  );
  const { data: job, error } = await service
    .from("print_jobs")
    .insert({
      vendor_id: vendorId,
      job_type: "label",
      source_kit: sourceKit,
      source_ref: crypto.randomUUID(),
      location_id: locationId,
      payload,
    })
    .select("id")
    .single();
  if (error || !job) {
    console.error("sendTestLabelJob: insert failed", error?.message);
    return failed("label");
  }

  // Push-based printers (4G) only receive a job when we send it; polling
  // printers pick it up on their own, so dispatch is a no-op for them.
  try {
    await dispatchJob(job.id);
  } catch (err) {
    console.error("sendTestLabelJob: dispatchJob failed", err);
  }
  return {
    ok: true,
    jobId: job.id,
    offline: isOffline(printer),
    designIgnored,
  };
}

/** A sample order as the customer and kitchen copies a real receipt order produces. */
export async function sendTestReceiptJobs({
  vendorId,
  locationId,
  sourceKit,
  printer,
}: Omit<Send, "service">): Promise<
  { ok: true; offline: boolean } | TestRefusal
> {
  const vendorName = printer.display_name.trim().slice(0, 60);
  const sample = parseReceiptPayload({
    _printkit_receipt: "v1",
    order_number: "A042",
    ...(vendorName ? { vendor_name: vendorName } : {}),
    customer_name: "Sample customer",
    items: SAMPLE_RECEIPT_ITEMS,
    notes: "Please pack the chilli separately",
    total: 17.5,
    paid: false,
    created_at: new Date().toISOString(),
  });
  if (!sample.ok) {
    console.error("sendTestReceiptJobs: sample invalid", sample.error);
    return failed("receipt");
  }

  const result = await insertReceiptPair({
    vendorId,
    sourceKit,
    sourceRef: crypto.randomUUID(),
    locationId,
    payload: sample.payload,
  });
  if (!result.ok) return failed("receipt");

  try {
    await dispatchJobs([result.jobIds.customer, result.jobIds.kitchen]);
  } catch (err) {
    console.error("sendTestReceiptJobs: dispatch failed", err);
  }
  return { ok: true, offline: isOffline(printer) };
}
