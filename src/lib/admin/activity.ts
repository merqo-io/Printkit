import { createServiceClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/types";

export const ACTIVITY_PAGE_SIZE = 25;

export type ActivityFilters = { action: string; from: string; to: string };

export type ActivityEntry = {
  id: string;
  actor: string;
  action: string;
  target: string | null;
  detail: string | null;
  createdAt: string;
};

export type ActivityResult =
  | { status: "ok"; entries: ActivityEntry[]; total: number }
  | { status: "past-end" }
  | { status: "failed" };

// Midnight in Singapore, the zone the table shows, or null for a bad date.
function sgMidnight(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utc = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(utc.getTime()) || !utc.toISOString().startsWith(day)) {
    return null;
  }
  return new Date(`${day}T00:00:00+08:00`);
}

export function parseActivityParams(
  params: Record<string, string | string[] | undefined>,
): { filters: ActivityFilters; page: number } {
  const one = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const day = (key: string) => (sgMidnight(one(key)) ? one(key) : "");
  const page = Number(one("page"));
  return {
    filters: { action: one("action"), from: day("from"), to: day("to") },
    page: Number.isSafeInteger(page) && page > 1 ? page : 1,
  };
}

function describeDetail(detail: Json | null): string | null {
  if (detail === null) return null;
  if (typeof detail !== "object" || Array.isArray(detail)) {
    return typeof detail === "string" ? detail : JSON.stringify(detail);
  }
  const { reason, ...rest } = detail;
  const parts = Object.entries(rest).map(
    ([key, value]) =>
      `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`,
  );
  if (typeof reason === "string") parts.unshift(`Reason: ${reason}`);
  return parts.length ? parts.join(", ") : null;
}

export async function listActivity(
  { action, from, to }: ActivityFilters,
  page: number,
): Promise<ActivityResult> {
  try {
    const service = await createServiceClient();
    let query = service
      .from("admin_audit")
      .select("id, admin_id, action, target_id, detail, created_at", {
        count: "exact",
      });
    if (action) {
      // The table shows "a_b" as "A b", so staff type it with spaces.
      const raw = action.replace(/\s+/g, "_");
      query = query.ilike("action", `%${raw.replace(/[\\%_]/g, "\\$&")}%`);
    }
    const start = sgMidnight(from);
    if (start) query = query.gte("created_at", start.toISOString());
    const end = sgMidnight(to);
    if (end) {
      end.setUTCDate(end.getUTCDate() + 1);
      query = query.lt("created_at", end.toISOString());
    }
    const offset = (page - 1) * ACTIVITY_PAGE_SIZE;
    const { data, count, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + ACTIVITY_PAGE_SIZE - 1);

    // PostgREST refuses an offset beyond the last row.
    if (error?.code === "PGRST103") return { status: "past-end" };
    if (error || count === null) {
      console.error("admin activity read failed", error?.message);
      return { status: "failed" };
    }
    if (page > 1 && data.length === 0) return { status: "past-end" };
    return {
      status: "ok",
      total: count,
      entries: data.map((row) => ({
        id: row.id,
        actor: row.admin_id,
        action: row.action,
        target: row.target_id,
        detail: describeDetail(row.detail),
        createdAt: row.created_at,
      })),
    };
  } catch (err) {
    console.error("admin activity read failed", err);
    return { status: "failed" };
  }
}
