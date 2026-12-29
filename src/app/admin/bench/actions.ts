"use server";

import type { ActionResult } from "@merqo/ui/kit-api";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/access";
import {
  BENCH_LABEL_MAX,
  BOOTH_NOT_FOUND,
  findBenchBooth,
  insertBenchBooth,
  removeBenchBooth,
  updateBenchBooth,
} from "@/lib/admin/bench";
import { runAdminAction } from "@/lib/admin/runner";

const labelSchema = z.string().trim().min(1).max(BENCH_LABEL_MAX);
const idSchema = z.uuid();

const BAD_LABEL: ActionResult = {
  success: false,
  error: `Enter a name of up to ${BENCH_LABEL_MAX} characters.`,
};
const BAD_ID: ActionResult = { success: false, error: BOOTH_NOT_FOUND };

function refreshed(result: ActionResult): ActionResult {
  // A failed delete may still have removed rows, so refresh either way.
  revalidatePath("/admin/bench");
  return result;
}

export async function createBoothAction(label: string): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const name = labelSchema.safeParse(label);
  if (!name.success) return BAD_LABEL;
  const id = crypto.randomUUID();
  return refreshed(
    await runAdminAction(
      "printkit.bench_booth.create",
      { targetId: id, detail: { label: name.data } },
      () => insertBenchBooth(user.id, id, name.data),
    ),
  );
}

export async function renameBoothAction(
  id: string,
  label: string,
): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const booth = idSchema.safeParse(id);
  if (!booth.success) return BAD_ID;
  const name = labelSchema.safeParse(label);
  if (!name.success) return BAD_LABEL;
  const found = await findBenchBooth(user.id, booth.data, "rename");
  if (!found.success) return refreshed(found);
  return refreshed(
    await runAdminAction(
      "printkit.bench_booth.rename",
      { targetId: booth.data, detail: { from: found.label, to: name.data } },
      () => updateBenchBooth(user.id, booth.data, name.data),
    ),
  );
}

export async function deleteBoothAction(id: string): Promise<ActionResult> {
  const { user } = await requireAdmin();
  const booth = idSchema.safeParse(id);
  if (!booth.success) return BAD_ID;
  const found = await findBenchBooth(user.id, booth.data, "delete");
  if (!found.success) return refreshed(found);
  return refreshed(
    await runAdminAction(
      "printkit.bench_booth.delete",
      { targetId: booth.data, detail: { label: found.label } },
      () => removeBenchBooth(user.id, booth.data),
    ),
  );
}
