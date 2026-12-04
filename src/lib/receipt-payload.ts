import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);

const itemSchema = z.object({
  name: text(120),
  qty: z.number().int().min(1).max(999),
  options: text(200).optional(),
  price: z.number().finite().min(0).optional(),
});

export const receiptPayloadSchema = z.object({
  _printkit_receipt: z.literal("v1"),
  order_number: text(40),
  customer_name: text(60).optional(),
  vendor_name: text(60).optional(),
  items: z.array(itemSchema).min(1).max(100),
  notes: text(300).optional(),
  total: z.number().finite().min(0).optional(),
  paid: z.boolean().optional(),
  created_at: z.iso.datetime({ offset: true }).optional(),
});

export type ReceiptPayload = z.infer<typeof receiptPayloadSchema>;

export function parseReceiptPayload(
  input: unknown,
): { ok: true; payload: ReceiptPayload } | { ok: false; error: string } {
  const parsed = receiptPayloadSchema.safeParse(input);
  if (parsed.success) return { ok: true, payload: parsed.data };
  const issue = parsed.error.issues[0];
  const path = issue?.path.join(".");
  return {
    ok: false,
    error: path ? `${path}: ${issue?.message}` : (issue?.message ?? "Invalid"),
  };
}
