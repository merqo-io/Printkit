import { createServiceClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/types";

// recordAudit from @merqo/ui/admin swallows errors, so it cannot promise a row.
export async function writeAudit(entry: {
  adminId: string;
  action: string;
  targetId: string;
  detail: Json;
}): Promise<boolean> {
  try {
    const service = await createServiceClient();
    const { error } = await service.from("admin_audit").insert({
      admin_id: entry.adminId,
      action: entry.action,
      target_id: entry.targetId,
      detail: entry.detail,
    });
    if (error) console.error("admin audit write failed", error.message);
    return !error;
  } catch (err) {
    console.error("admin audit write failed", err);
    return false;
  }
}
