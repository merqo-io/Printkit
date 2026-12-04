import {
  buildReceipt,
  type PaperWidthMm,
  type Receipt,
  type ReceiptVariant,
} from "@/lib/receipt-layout";
import {
  parseReceiptPayload,
  type ReceiptPayload,
} from "@/lib/receipt-payload";
import { getCatalogEntry, isReceiptPrinter } from "@/lib/printer-catalog";
import type { Json } from "@/lib/types";

export const RECEIPT_VARIANTS: readonly ReceiptVariant[] = [
  "customer",
  "kitchen",
];

// The Virtual printer is a label-kind catalog entry but previews 80mm paper.
const DEFAULT_PAPER_WIDTH_MM: PaperWidthMm = 80;

/** Longest suffix a variant adds to the kit's source_ref (":customer"). */
export const RECEIPT_REF_SUFFIX_MAX = 9;

export function receiptSourceRef(ref: string, variant: ReceiptVariant): string {
  return `${ref}:${variant}`;
}

export function receiptJobPayload(
  payload: ReceiptPayload,
  variant: ReceiptVariant,
): Record<string, unknown> {
  return { ...payload, variant };
}

export function readReceiptJob(
  payload: Json,
): { payload: ReceiptPayload; variant: ReceiptVariant } | null {
  const parsed = parseReceiptPayload(payload);
  if (!parsed.ok) return null;
  const variant = (payload as { variant?: unknown }).variant;
  if (variant !== "customer" && variant !== "kitchen") return null;
  return { payload: parsed.payload, variant };
}

export function paperWidthFor(catalogId: string): PaperWidthMm {
  const entry = getCatalogEntry(catalogId);
  if (entry && isReceiptPrinter(entry)) {
    return entry.paperWidthMm ?? DEFAULT_PAPER_WIDTH_MM;
  }
  return DEFAULT_PAPER_WIDTH_MM;
}

/** A receipt job that cannot be printed; the job is failed, never drawn as a label. */
export class ReceiptJobError extends Error {}

export function isReceiptJobPayload(payload: Json): boolean {
  return (
    typeof payload === "object" &&
    payload !== null &&
    !Array.isArray(payload) &&
    "_printkit_receipt" in payload
  );
}

/** Splits a stored receipt ref back into the kit's order ref and the copy. */
export function splitReceiptRef(
  sourceRef: string,
): { ref: string; variant: ReceiptVariant } | null {
  for (const variant of RECEIPT_VARIANTS) {
    const suffix = `:${variant}`;
    if (sourceRef.endsWith(suffix)) {
      return { ref: sourceRef.slice(0, -suffix.length), variant };
    }
  }
  return null;
}

/**
 * Null for a label job. Throws ReceiptJobError for a receipt job that does
 * not parse or whose printer takes labels only (the Virtual printer previews
 * receipts, so it is allowed).
 */
export function buildJobReceipt(
  payload: Json,
  catalogId: string,
): Receipt | null {
  if (!isReceiptJobPayload(payload)) return null;
  const job = readReceiptJob(payload);
  if (!job) throw new ReceiptJobError("Receipt job payload is invalid.");
  const entry = getCatalogEntry(catalogId);
  if (!entry || (!isReceiptPrinter(entry) && entry.id !== "virtual")) {
    throw new ReceiptJobError("This printer cannot print receipts.");
  }
  return buildReceipt(job.payload, {
    variant: job.variant,
    paperWidthMm: paperWidthFor(catalogId),
  });
}
