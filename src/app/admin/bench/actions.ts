"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/access";
import {
  BENCH_LABEL_MAX,
  createBenchBooth,
  deleteBenchBooth,
  renameBenchBooth,
  type BenchWriteResult,
} from "@/lib/admin/bench";

const labelSchema = z.string().trim().min(1).max(BENCH_LABEL_MAX);
const idSchema = z.uuid();

const BAD_LABEL: BenchWriteResult = {
  ok: false,
  error: `Enter a name of up to ${BENCH_LABEL_MAX} characters.`,
};
const BAD_ID: BenchWriteResult = {
  ok: false,
  error: "Booth not found. Reload the page.",
};

function refreshed(result: BenchWriteResult): BenchWriteResult {
  // A failed delete may still have removed rows, so refresh either way.
  revalidatePath("/admin/bench");
  return result;
}

export async function createBoothAction(
  label: string,
): Promise<BenchWriteResult> {
  const { user } = await requireAdmin();
  const name = labelSchema.safeParse(label);
  if (!name.success) return BAD_LABEL;
  return refreshed(await createBenchBooth(user.id, name.data));
}

export async function renameBoothAction(
  id: string,
  label: string,
): Promise<BenchWriteResult> {
  const { user } = await requireAdmin();
  const booth = idSchema.safeParse(id);
  if (!booth.success) return BAD_ID;
  const name = labelSchema.safeParse(label);
  if (!name.success) return BAD_LABEL;
  return refreshed(await renameBenchBooth(user.id, booth.data, name.data));
}

export async function deleteBoothAction(id: string): Promise<BenchWriteResult> {
  const { user } = await requireAdmin();
  const booth = idSchema.safeParse(id);
  if (!booth.success) return BAD_ID;
  return refreshed(await deleteBenchBooth(user.id, booth.data));
}
