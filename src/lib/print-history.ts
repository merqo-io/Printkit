import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import type { PrintJob } from "@/lib/print-jobs-list";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";
import { failedLabels } from "@/lib/failed-labels";

const cursorSchema = z.object({
  createdAt: z.string().datetime({ offset: true }),
  id: z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase()),
});
type Cursor = z.infer<typeof cursorSchema>;
export function decodeHistoryCursor(value?: string): Cursor | null {
  if (!value) return null;
  if (value.length > 512) throw new Error("Invalid history cursor");
  try {
    return cursorSchema.parse(
      JSON.parse(Buffer.from(value, "base64url").toString("utf8")),
    );
  } catch {
    throw new Error("Invalid history cursor");
  }
}
/** True when `value` decodes to a history cursor; false for any malformed one. */
export function isHistoryCursor(value: string): boolean {
  try {
    return decodeHistoryCursor(value) !== null;
  } catch {
    return false;
  }
}
function encodeCursor(row: PrintJob): string {
  return Buffer.from(
    JSON.stringify(
      cursorSchema.parse({ createdAt: row.created_at, id: row.id }),
    ),
  ).toString("base64url");
}

const SEARCH_MAX_LENGTH = 64;
// LIKE wildcards, PostgREST's "*" alias and everything that could end the quoted
// value or the or() list. "_" matches any one character, so a name holding one
// of these is still found.
const UNSAFE_IN_SEARCH = /[%_*,()"\\\p{Cc}]/gu;
const searchSchema = z.string();

/** Cuts to the cap without leaving half of a surrogate pair. */
function capSearch(value: string): string {
  return value
    .slice(0, SEARCH_MAX_LENGTH)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim();
}

/**
 * Reads `?q=`. `text` is what the vendor typed, without a leading "#" and capped,
 * for the field and links; `term` is the form that is safe inside a filter string. Null means no search.
 */
export function parseHistorySearch(
  value: unknown,
): { text: string; term: string } | null {
  const parsed = searchSchema.safeParse(value);
  if (!parsed.success) return null;
  // Order numbers are stored without the "#" that people write before them. It
  // goes before the cap so that parsing `text` again gives the same `term`.
  const text = capSearch(parsed.data.replace(/^[#\s]+/, "").trimEnd());
  const term = text.replace(UNSAFE_IN_SEARCH, "_");
  if (/^[_\s]*$/.test(term)) return null;
  return { text, term };
}

/** The filtered rows after `cursor`, before ordering and the limit. */
function historyQuery(
  supabase: SupabaseClient<Database, "printkit">,
  vendorId: string,
  filters: {
    unrouted?: boolean;
    failed?: boolean;
    term?: string;
    cursor: Cursor | null;
  },
) {
  const { term, cursor } = filters;
  let query = supabase
    .from("print_jobs")
    .select("*, print_locations(label)")
    .eq("vendor_id", vendorId)
    .neq("source_kit", BENCH_SOURCE_KIT);
  if (filters.unrouted)
    query = query.is("location_id", null).eq("status", "queued");
  if (filters.failed) query = failedLabels(query);
  if (term)
    query = query.or(
      `payload->>customer_name.ilike."*${term}*",payload->>order_number.ilike."*${term}*"`,
    );
  if (cursor)
    query = query.or(
      "created_at.lt." +
        cursor.createdAt +
        ",and(created_at.eq." +
        cursor.createdAt +
        ",id.lt." +
        cursor.id +
        ")",
    );
  return query;
}

export async function listPrintHistoryPage(
  supabase: SupabaseClient<Database, "printkit">,
  vendorId: string,
  options: {
    unrouted?: boolean;
    failed?: boolean;
    search?: string;
    cursor?: string;
  } = {},
): Promise<{ jobs: PrintJob[]; nextCursor: string | null }> {
  let cursor = decodeHistoryCursor(options.cursor);
  const term = parseHistorySearch(options.search)?.term;
  const rows: PrintJob[] = [];
  while (rows.length < 51) {
    const query = historyQuery(supabase, vendorId, {
      unrouted: options.unrouted,
      failed: options.failed,
      term,
      cursor,
    });
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(51 - rows.length);
    if (error)
      throw new Error("Could not load print history", { cause: error });
    const batch = (data ?? []) as PrintJob[];
    if (batch.length === 0) break;
    const last = batch[batch.length - 1];
    const next = cursorSchema.parse({
      createdAt: last.created_at,
      id: last.id,
    });
    // The filter only returns rows past the cursor; this guards the loop against
    // a repeated page. Comparing as dates would drop the microseconds that
    // separate the labels of one batch.
    if (next.createdAt === cursor?.createdAt && next.id === cursor.id) {
      throw new Error("Print history cursor did not advance");
    }
    rows.push(...batch);
    cursor = next;
  }
  const jobs = rows.slice(0, 50);
  return {
    jobs,
    nextCursor: rows.length > 50 ? encodeCursor(jobs[jobs.length - 1]) : null,
  };
}
