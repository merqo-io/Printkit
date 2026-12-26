import { notFound } from "next/navigation";
import { parseAdminVendorListParams, type AdminSearchParams } from "@merqo/ui";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { loadFailed } from "@/lib/admin/load-failed";
import {
  listOfflinePrinters,
  listSupportLabels,
  vendorNames,
} from "@/lib/admin/support";
import { supportView } from "@/lib/admin/support-views";
import { uuidSchema } from "@/lib/schemas";
import { AdminMain } from "../admin-main";
import { LabelRows, PrinterRows, SupportList } from "./support-list";

// eslint-disable-next-line merqo-admin/access-check -- a title needs membership only; the page body calls requireAdmin, which gate.test.ts proves
export function generateMetadata() {
  return adminMetadata("Admin support");
}

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  await requireAdmin();

  const params = await searchParams;
  const view = supportView(params.view);
  const { page } = parseAdminVendorListParams(params);
  let vendor: string | undefined;
  // `?vendor=` is untrusted, so only a UUID reaches a query.
  if (params.vendor !== undefined) {
    const parsed = uuidSchema.safeParse(params.vendor);
    if (!parsed.success) notFound();
    vendor = parsed.data.toLowerCase();
  }
  const named = vendor
    ? await vendorNames([vendor]).catch(loadFailed)
    : undefined;
  const filter = vendor
    ? { id: vendor, name: named?.get(vendor) ?? vendor }
    : undefined;
  const asked = { vendor, page };

  return (
    <AdminMain>
      {view === "offline" ? (
        <SupportList
          view={view}
          page={page}
          vendor={filter}
          result={await listOfflinePrinters(asked).catch(loadFailed)}
          renderRows={(rows) => <PrinterRows printers={rows} />}
        />
      ) : (
        <SupportList
          view={view}
          page={page}
          vendor={filter}
          result={await listSupportLabels(view, asked).catch(loadFailed)}
          renderRows={(rows) => <LabelRows labels={rows} />}
        />
      )}
    </AdminMain>
  );
}
