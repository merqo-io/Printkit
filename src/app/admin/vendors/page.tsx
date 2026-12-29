import Form from "next/form";
import Link from "next/link";
import {
  AdminVendorList,
  parseAdminVendorListParams,
  type AdminSearchParams,
  type DataTableColumn,
} from "@merqo/ui";
import { Badge } from "@merqo/ui/primitives";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { loadFailed } from "@/lib/admin/load-failed";
import { listVendors, type VendorListRow } from "@/lib/admin/vendors";
import { PLAN_NAMES } from "./plan-names";

// eslint-disable-next-line merqo-admin/access-check -- a title needs membership only; the page body calls requireAdmin, which gate.test.ts proves
export function generateMetadata() {
  return adminMetadata("Admin vendors");
}

const count = (value: number) => <span className="tabular-nums">{value}</span>;

const COLUMNS: DataTableColumn<VendorListRow>[] = [
  {
    header: "Why",
    // The floor keeps a phone's scrolling table from stacking it word by word.
    cell: (v) => (
      <span className="text-muted-foreground block min-w-48">
        {v.reason ?? "None"}
      </span>
    ),
  },
  {
    header: "Plan",
    cell: (v) => (
      <Badge variant={v.plan.kind === "free" ? "outline" : "default"}>
        {PLAN_NAMES[v.plan.kind]}
      </Badge>
    ),
  },
  { header: "Booths", cell: (v) => count(v.booths), align: "end" },
  { header: "Printers", cell: (v) => count(v.printers), align: "end" },
  { header: "Last 14 days", cell: (v) => count(v.recentJobs), align: "end" },
];

export default async function AdminVendorsPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  await requireAdmin();

  const state = parseAdminVendorListParams(await searchParams);
  const result = await listVendors(state).catch(loadFailed);

  return (
    <AdminVendorList
      state={state}
      result={result}
      columns={COLUMNS}
      description="Most urgent first. Last 14 days counts print jobs, without test prints."
      LinkComponent={Link}
      FormComponent={Form}
    />
  );
}
