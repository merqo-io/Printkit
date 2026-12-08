import { payloadField, payloadPositiveInt } from "@/lib/print-job-payload";
import {
  renderStickerTemplate,
  type StickerValues,
} from "@/lib/render-sticker-template";
import { loadStickerLogos, parseStickerTemplate } from "@/lib/sticker-logos";
import type { StickerTemplate } from "@/lib/sticker-template";
import type { Json } from "@/lib/types";

export const STICKER_SNAPSHOT_KEY = "_printkit_sticker_template";
const QUEUE_SLOT_ELEMENT_ID = "10000000-0000-4000-8000-0000000000f1";

function snapshotOf(payload: Json): Json | null {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload))
    return null;
  return payload[STICKER_SNAPSHOT_KEY] ?? null;
}

/** True when the frozen design has a booth name line that the order did not fill. */
export function needsBoothFallback(payload: Json): boolean {
  if (payloadField(payload, "booth_name", "").trim()) return false;
  const template = parseStickerTemplate(snapshotOf(payload));
  return !!template?.elements.some(
    (element) =>
      !element.hidden &&
      element.kind === "field" &&
      element.field === "booth_name",
  );
}

type Box = { xMm: number; yMm: number; widthMm: number; heightMm: number };

const QUEUE_BOX = { widthMm: 14, heightMm: 3.5 };
const QUEUE_MIN_TRIMMED_WIDTH_MM = 10;
const SCAN_STEP_MM = 0.25;

function overlaps(a: Box, b: Box): boolean {
  return (
    a.xMm < b.xMm + b.widthMm &&
    b.xMm < a.xMm + a.widthMm &&
    a.yMm < b.yMm + b.heightMm &&
    b.yMm < a.yMm + a.heightMm
  );
}

function freeQueueSlot(template: StickerTemplate): Box | null {
  const x = template.widthMm - template.marginMm - QUEUE_BOX.widthMm;
  const bottom = template.heightMm - template.marginMm - QUEUE_BOX.heightMm;
  if (x < 0 || bottom < 0) return null;
  for (let y = bottom; y >= template.marginMm; y -= SCAN_STEP_MM) {
    const slot = { xMm: x, yMm: y, ...QUEUE_BOX };
    if (!template.elements.some((e) => !e.hidden && overlaps(slot, e)))
      return slot;
  }
  return null;
}

/** Bottom-right slot made free by narrowing text fields that reach into it; null if a logo or a too-narrow field is in the way. */
function trimmedQueueSlot(
  template: StickerTemplate,
): { slot: Box; elements: StickerTemplate["elements"] } | null {
  const slot = {
    xMm: template.widthMm - template.marginMm - QUEUE_BOX.widthMm,
    yMm: template.heightMm - template.marginMm - QUEUE_BOX.heightMm,
    ...QUEUE_BOX,
  };
  const elements: StickerTemplate["elements"] = [];
  for (const element of template.elements) {
    if (element.hidden || !overlaps(slot, element)) {
      elements.push(element);
      continue;
    }
    const widthMm = slot.xMm - element.xMm - 0.5;
    if (element.kind === "logo" || widthMm < QUEUE_MIN_TRIMMED_WIDTH_MM)
      return null;
    elements.push({ ...element, widthMm });
  }
  return { slot, elements };
}

/** Adds a small queue line to a design that has no queue_position slot, without overlapping anything else. */
export function withQueueFallback(
  template: StickerTemplate,
  queue: number | null,
): StickerTemplate {
  if (queue === null) return template;
  if (
    template.elements.some(
      (e) => e.kind === "field" && e.field === "queue_position",
    )
  )
    return template;
  const free = freeQueueSlot(template);
  const placement = free
    ? { slot: free, elements: template.elements }
    : trimmedQueueSlot(template);
  if (!placement) return template;
  return {
    ...template,
    elements: [
      ...placement.elements,
      {
        id: QUEUE_SLOT_ELEMENT_ID,
        kind: "field",
        field: "queue_position",
        ...placement.slot,
        fontSizeMm: 2.5,
        bold: false,
        align: "right",
      },
    ],
  };
}

function valuesFrom(payload: Json, boothFallback: string): StickerValues {
  const orderNumber = payloadField(payload, "order_number", "").trim();
  const index = payloadField(payload, "label_index", "");
  const total = payloadField(payload, "label_total", "");
  const queue = payloadPositiveInt(payload, "queue_position");
  return {
    order_number: orderNumber ? `#${orderNumber}` : "?",
    customer_name: payloadField(payload, "customer_name", "").trim(),
    queue_position: queue ? `Queue #${queue}` : "",
    item_name: payloadField(payload, "item_name", "").trim(),
    item_options: payloadField(payload, "item_options", "").trim(),
    unit_position: index && total ? `${index} / ${total}` : "",
    // qkit does not always send booth_name; the location name stands in, else the line stays empty.
    booth_name:
      payloadField(payload, "booth_name", "").trim() || boothFallback.trim(),
  };
}

export type SnapshotRenderOptions = {
  dpi: number;
  /** Whose logo folder this job may read from. */
  owner: { vendorId: string; locationId: string };
  /** The printer's label size; the design is scaled to fit it. */
  fitTo?: { widthMm: number; heightMm: number };
  /** Location name used when the order carries no booth_name. */
  boothFallback?: string;
};

/**
 * Renders a job from the template snapshot the database froze onto it at
 * order time, so a later design edit never changes a queued label. Returns
 * null (caller uses the default label) when there is no snapshot or it no
 * longer validates or renders; long text and unusable logos never fail here,
 * they are fitted or skipped.
 */
export async function renderSnapshotLabel(
  payload: Json,
  options: SnapshotRenderOptions,
): Promise<Buffer | null> {
  const snapshot = snapshotOf(payload);
  if (snapshot === null) return null;
  const order = payloadField(payload, "order_number", "?");
  const ref = `order ${order} label ${payloadField(payload, "label_index", "?")}`;
  try {
    const template = parseStickerTemplate(snapshot);
    const logos = template
      ? await loadStickerLogos(template, options.owner, undefined, ref)
      : undefined;
    const result = renderStickerTemplate(
      template
        ? withQueueFallback(
            template,
            payloadPositiveInt(payload, "queue_position"),
          )
        : snapshot,
      valuesFrom(payload, options.boothFallback ?? ""),
      options.dpi,
      { overflow: "fit", logos, fitTo: options.fitTo },
    );
    if (result.ok) return result.png;
    console.error("sticker snapshot not rendered", ref, result.error);
  } catch (err) {
    console.error("sticker snapshot render threw", ref, err);
  }
  return null;
}
