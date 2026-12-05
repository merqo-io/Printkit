import { createServiceClient } from "@/lib/supabase/server";

/** Fails closed: any error reads as "not an admin". */
export async function isPlatformAdmin(userId: string): Promise<boolean> {
  try {
    const service = await createServiceClient();
    const { data, error } = await service
      .from("admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    return !error && data !== null;
  } catch {
    return false;
  }
}
