// Reads behind the staff Support page. A failed read throws, so a list is never
// shown short. Of a job's payload only the order number is selected, as the rest
// holds customer names. Callback URLs and device references are never selected.
import { ADMIN_PAGE_SIZE, sliceAdminPage } from "@merqo/ui/admin";
import {
  failedJobs,
  realJobs,
  stuckJobs,
  unroutedJobs,
} from "@/lib/admin/job-filters";
import { readTrackedPrinters } from "@/lib/admin/overview";
import type { SupportView } from "@/lib/admin/support-views";
import { readVendorEmail } from "@/lib/admin/vendor-rule";
import { payloadField } from "@/lib/print-job-payload";
import { createServiceClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/types";

type Service = Awaited<ReturnType<typeof createServiceClient>>;

export type LabelView = Exclude<SupportView, "offline">;

const FILTERS = {
  failed: failedJobs,
  stuck: stuckJobs,
  unrouted: unroutedJobs,
} satisfies Record<LabelView, unknown>;

/** Display names by vendor id: the email, or the id when it cannot be read. */
export async function vendorNames(ids: string[], service?: Service) {
  const client = service ?? (await createServiceClient());
  return new Map(
    await Promise.all(
      [...new Set(ids)].map(async (id) => {
        const email = await readVendorEmail(client, id).catch((err) => {
          console.error("admin support: email lookup failed", err);
          return null;
        });
        return [id, email || id] as const;
      }),
    ),
  );
}

// Unchecked kit JSON: only a string counts, as in the vendor's History, since an
// object could carry a customer's name. Invisible characters would leave a bare
// "#" or reorder a dialog title.
function orderTag(value: Json) {
  const number = payloadField({ order_number: value }, "order_number", "")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim()
    .replace(/^[#\s]+/, "");
  return number ? `#${Array.from(number).slice(0, 40).join("")}` : null;
}

type Asked = { vendor?: string; page: number };

/** One page of a label view, newest first, and the count across all pages. */
export async function listSupportLabels(
  view: LabelView,
  { vendor, page }: Asked,
  now: Date = new Date(),
) {
  const service = await createServiceClient();
  // The page and the past-the-end count must apply the same filters.
  const matching = (options: { count: "exact"; head?: boolean }) => {
    const query = FILTERS[view](
      realJobs(
        service
          .from("print_jobs")
          .select(
            "id, vendor_id, source_kit, status, failure_reason, created_at, print_locations(label), order_number:payload->order_number",
            options,
          ),
      ),
      now,
    );
    return vendor ? query.eq("vendor_id", vendor) : query;
  };
  const start = (page - 1) * ADMIN_PAGE_SIZE;
  const { data, count, error } = await matching({ count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + ADMIN_PAGE_SIZE - 1);

  // PostgREST refuses an offset beyond the last row, and gives no count.
  if (error?.code === "PGRST103") {
    const past = await matching({ count: "exact", head: true });
    if (past.error || past.count === null) {
      throw new Error(past.error?.message ?? "no count returned");
    }
    return { rows: [], total: past.count };
  }
  if (error || count === null) {
    throw new Error(error?.message ?? "no count returned");
  }

  const names = await vendorNames(
    data.map((job) => job.vendor_id),
    service,
  );
  return {
    total: count,
    rows: data.map(({ vendor_id, print_locations, order_number, ...job }) => ({
      ...job,
      order: orderTag(order_number),
      vendor: { id: vendor_id, name: names.get(vendor_id) ?? vendor_id },
      booth: print_locations?.label ?? null,
    })),
  };
}

/** One page of offline printers, never seen first, then longest offline. */
export async function listOfflinePrinters(
  { vendor, page }: Asked,
  now: Date = new Date(),
) {
  const service = await createServiceClient();
  const { offline } = await readTrackedPrinters(service, now, vendor);
  const seen = (at: string | null) => (at ? Date.parse(at) : 0);
  offline.sort(
    (a, b) =>
      seen(a.last_seen_at) - seen(b.last_seen_at) || a.id.localeCompare(b.id),
  );
  const { rows, total } = sliceAdminPage(offline, page);
  const names = await vendorNames(
    rows.map((printer) => printer.vendor_id),
    service,
  );
  return {
    total,
    rows: rows.map(({ vendor_id, print_locations, ...printer }) => ({
      ...printer,
      vendor: { id: vendor_id, name: names.get(vendor_id) ?? vendor_id },
      booth: print_locations.label,
    })),
  };
}

export type SupportLabel = Awaited<
  ReturnType<typeof listSupportLabels>
>["rows"][number];
export type OfflinePrinter = Awaited<
  ReturnType<typeof listOfflinePrinters>
>["rows"][number];
