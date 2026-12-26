import { NextResponse } from "next/server";
import { readBoundedForm, RequestBodyError } from "@/lib/bounded-json";
import { createVerify } from "node:crypto";
import { recordOpsEvent } from "@/lib/ops-events";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";
import { updatePrintJobStatus } from "@/lib/print-jobs";
import { throttleAuthFailure } from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/server";
import { feieCallbackFieldsSchema } from "@/lib/schemas";

/**
 * Feie's documented string to sign: every posted field except `sign` and
 * empty values, sorted by name, joined as `name=value&name=value`. For a
 * normal result that is `orderId=...&status=1&stime=...`.
 */
function signingString(form: FormData): string {
  const pairs: Array<[string, string]> = [];
  for (const [name, value] of form.entries()) {
    if (name === "sign" || typeof value !== "string" || value === "") continue;
    pairs.push([name, value]);
  }
  // Plain code-unit order, which is Feie's "ASCII ascending".
  pairs.sort(([a], [b]) => {
    if (a === b) return 0;
    return a < b ? -1 : 1;
  });
  return pairs.map(([name, value]) => `${name}=${value}`).join("&");
}

/**
 * Feie reports a print result here, form-encoded and signed with
 * SHA256withRSA, so an unsigned or badly signed request changes nothing:
 * this route is reachable by anyone, and a forged callback would otherwise
 * mark a vendor's labels printed.
 */
type SignatureCheck = "ok" | "public_key_missing" | "signature_invalid";

function verifySignature(payload: string, signature: string): SignatureCheck {
  const publicKey = process.env.FEIE_CALLBACK_PUBLIC_KEY;
  if (!publicKey) {
    console.error("feie callback: FEIE_CALLBACK_PUBLIC_KEY is not set");
    return "public_key_missing";
  }

  try {
    const verifier = createVerify("RSA-SHA256");
    verifier.update(payload, "utf8");
    verifier.end();
    return verifier.verify(publicKey, signature, "base64")
      ? "ok"
      : "signature_invalid";
  } catch (err) {
    console.error("feie callback: signature check failed", err);
    return "signature_invalid";
  }
}

// An orderId that matches no job has no vendor to log against.
async function recordRejectedCallback(
  driverRef: string,
  code: Exclude<SignatureCheck, "ok">,
): Promise<void> {
  try {
    const supabase = await createServiceClient();
    const { data } = await supabase
      .from("print_jobs")
      .select("id, vendor_id, source_kit")
      .eq("driver_ref", driverRef)
      .maybeSingle();
    if (!data || data.source_kit === BENCH_SOURCE_KIT) return;
    await recordOpsEvent(supabase, {
      vendorId: data.vendor_id,
      kind: "webhook_rejected",
      ref: data.id,
      code,
    });
  } catch {
    console.error("feie callback: rejection log failed");
  }
}

/**
 * Feie expects the literal body SUCCESS within 5 seconds and retries
 * anything else.
 */
function acknowledged(): Response {
  return new Response("SUCCESS", {
    status: 200,
    headers: { "content-type": "text/plain" },
  });
}

type CallbackJob = {
  id: string;
  status: string;
  failure_reason: string | null;
};

async function findJobByDriverRef(
  driverRef: string,
): Promise<{ ok: true; job: CallbackJob | null } | { ok: false }> {
  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("print_jobs")
    .select("id, status, failure_reason")
    .eq("driver_ref", driverRef)
    .maybeSingle();

  if (error) {
    console.error("feie callback: job lookup failed", error.message);
    return { ok: false };
  }
  return { ok: true, job: data };
}

// A missing public key is this server's fault, so it is never throttled.
async function refuse(
  request: Request,
  rejected?: { orderId: string; code: Exclude<SignatureCheck, "ok"> },
): Promise<Response> {
  if (rejected?.code !== "public_key_missing") {
    const limited = await throttleAuthFailure(request, "feie-fail");
    if (limited) return limited;
  }
  if (rejected) {
    await recordRejectedCallback(rejected.orderId, rejected.code);
  }
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

/**
 * The write a callback calls for, or null when the job is already settled. The
 * sweep gives up on a slow maker with `driver_error`, so a later "printed" for
 * that same attempt is the truth. A requeue clears driver_ref, so a newer
 * attempt never matches.
 */
function expectedState(
  job: CallbackJob,
  outcome: "printed" | "failed",
  driverRef: string,
) {
  if (job.status === "sent") {
    return { expectedStatus: "sent" as const, driverRef };
  }
  const lateSuccess =
    outcome === "printed" &&
    job.status === "failed" &&
    job.failure_reason === "driver_error";
  if (!lateSuccess) return null;
  return {
    expectedStatus: "failed" as const,
    failureReason: "driver_error" as const,
    driverRef,
  };
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await readBoundedForm(request);
  } catch (error) {
    const status = error instanceof RequestBodyError ? error.status : 400;
    return NextResponse.json({ error: "Invalid body" }, { status });
  }

  const fields = feieCallbackFieldsSchema.safeParse({
    orderId: String(form.get("orderId") ?? ""),
    status: String(form.get("status") ?? ""),
    sign: String(form.get("sign") ?? ""),
  });
  if (!fields.success) return refuse(request);
  const { orderId, status, sign: signature } = fields.data;

  const check = verifySignature(signingString(form), signature);
  if (check !== "ok") return refuse(request, { orderId, code: check });

  // An order that is not ours still gets SUCCESS: anything else makes Feie
  // retry a callback that can never succeed.
  const found = await findJobByDriverRef(orderId);
  if (!found.ok) {
    return NextResponse.json(
      { error: "Could not find print job." },
      { status: 500 },
    );
  }
  const { job } = found;
  const outcome = status === "1" ? "printed" : "failed";
  const conditions = job && expectedState(job, outcome, orderId);
  // Anything already settled is an idempotent acknowledgement.
  if (!job || !conditions) return acknowledged();

  const result = await updatePrintJobStatus(
    job.id,
    outcome,
    outcome === "failed" ? "device_reported_error" : undefined,
    conditions,
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return acknowledged();
}
