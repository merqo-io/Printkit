import { NextResponse } from "next/server";
import { RequestBodyError } from "@/lib/bounded-json";
import {
  resolveDevice,
  renderJobPng,
  logDeviceEventOnce,
  readCloudPollJob,
  claimCloudPollJob,
} from "@/lib/connectors/cloud-poll/service";
import { getCloudPollDriver } from "@/lib/connectors/cloud-poll/drivers";
import {
  peekClaimableJob,
  touchPrinterSeen,
  bindDeviceRef,
  type PrinterRow,
} from "@/lib/printers";
import { sweepLocation } from "@/lib/job-dispatch";
import { cloudPollJobToken } from "@/lib/connectors/cloud-poll/job-token";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { ReceiptJobError } from "@/lib/receipt-job";
import type { CloudPollDriver } from "@/lib/connectors/types";
import { deviceTokenSchema } from "@/lib/schemas";
import { hashDeviceToken } from "@/lib/device-credentials";
import {
  rateLimit,
  CLOUDPRNT_LIMIT,
  RATE_WINDOW_SECONDS,
  throttleAuthFailure,
} from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/server";

// A sweep or dispatch started here drains a 4G booth's queue after the response.
export const maxDuration = 300;

type RouteContext = { params: Promise<{ token: string }> };

type Device = { printer: PrinterRow; driver: CloudPollDriver };

const unauthorized = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });

// 503, not 401: the token may be fine, so the printer should keep asking.
const unavailable = () =>
  NextResponse.json({ error: "Try again" }, { status: 503 });

const tooMany = () =>
  NextResponse.json({ error: "Too many requests" }, { status: 429 });

// Keyed by the token's hash so the limiter table never holds a usable token.
async function withinLimit(context: RouteContext): Promise<boolean> {
  const token = (await context.params).token;
  return rateLimit(
    await createServiceClient(),
    `cloudprnt:${hashDeviceToken(token)}`,
    CLOUDPRNT_LIMIT,
    RATE_WINDOW_SECONDS,
  );
}

/**
 * Shared entry for all three methods: the URL token names the printer, the
 * printer names its driver, and the location gets its lazy sweep before any
 * work happens.
 */
async function openDevice(
  request: Request,
  context: RouteContext,
): Promise<Device | Response> {
  const rejected = async () =>
    (await throttleAuthFailure(request, "cloudprnt-fail")) ?? unauthorized();
  const token = deviceTokenSchema.safeParse((await context.params).token);
  if (!token.success) return rejected();
  let printer: PrinterRow | null;
  try {
    printer = await resolveDevice(token.data);
  } catch {
    return unavailable();
  }
  if (!printer) return rejected();

  const driver = getCloudPollDriver(printer.driver);
  if (!driver) {
    console.error("cloudprnt: no driver built for", printer.driver);
    return unauthorized();
  }

  await sweepLocation(printer.location_id);
  await touchPrinterSeen(printer);
  return { printer, driver };
}

/**
 * Binds the first device that presents this token, then refuses any other
 * hardware using it. A vendor who replaces the printer makes a new address,
 * which clears the binding.
 */
async function deviceMatches(
  printer: PrinterRow,
  deviceRef: string | null,
): Promise<boolean> {
  if (!deviceRef) return true;
  if (!printer.device_ref) {
    await bindDeviceRef(printer.id, deviceRef);
    return true;
  }
  if (printer.device_ref === deviceRef) return true;

  await logDeviceEventOnce(printer, "cloudprnt_mac_mismatch", {
    bound: printer.device_ref,
    presented: deviceRef,
  });
  return false;
}

export async function POST(request: Request, context: RouteContext) {
  if (!(await withinLimit(context))) return tooMany();
  const device = await openDevice(request, context);
  if (device instanceof Response) return device;

  let poll;
  try {
    poll = await device.driver.parsePoll(request);
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return NextResponse.json(
        { error: "Invalid request" },
        { status: error.status },
      );
    }
    throw error;
  }
  if (!(await deviceMatches(device.printer, poll.deviceRef))) {
    return unauthorized();
  }

  const job = await peekClaimableJob(device.printer.location_id);
  return device.driver.pollResponse(
    job ? { id: cloudPollJobToken(job) } : null,
  );
}

export async function GET(request: Request, context: RouteContext) {
  if (!(await withinLimit(context))) return tooMany();
  const device = await openDevice(request, context);
  if (device instanceof Response) return device;

  const token = deviceTokenSchema.safeParse(
    new URL(request.url).searchParams.get("token"),
  );
  let job;
  try {
    const revision = token.success
      ? await readCloudPollJob(token.data, device.printer.location_id)
      : null;
    if (!revision || revision.status !== "queued")
      return NextResponse.json(
        { error: "Unknown job revision" },
        { status: 404 },
      );
    job = await claimCloudPollJob(device.printer.location_id, revision);
  } catch {
    return unavailable();
  }
  if (!job) {
    return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  }

  let png: Buffer;
  try {
    png = await renderJobPng(job, device.printer);
  } catch (err) {
    if (!(err instanceof ReceiptJobError)) throw err;
    await updatePrintJobStatus(job.id, "failed", "driver_error", {
      expectedStatus: "sent",
    });
    return NextResponse.json({ error: err.message }, { status: 422 });
  }
  return device.driver.jobResponse(png, "image/png");
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!(await withinLimit(context))) return tooMany();
  const device = await openDevice(request, context);
  if (device instanceof Response) return device;

  const confirmation = device.driver.parseConfirmation(request);
  let job;
  try {
    job = await readCloudPollJob(
      confirmation.jobId,
      device.printer.location_id,
    );
  } catch {
    return unavailable();
  }
  if (!job)
    return NextResponse.json(
      { error: "Unknown job revision" },
      { status: 404 },
    );
  if (job.status === confirmation.outcome)
    return NextResponse.json({ ok: true });
  if (job.status !== "sent" || !job.sent_at)
    return NextResponse.json(
      { error: "Print attempt is no longer pending" },
      { status: 409 },
    );

  const result = await updatePrintJobStatus(
    job.id,
    confirmation.outcome,
    confirmation.outcome === "failed" ? "device_reported_error" : undefined,
    {
      locationId: device.printer.location_id,
      expectedStatus: "sent",
      sentAt: job.sent_at,
      requeuedAt: job.requeued_at,
    },
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
