import Form from "next/form";
import Link from "next/link";
import { AdminActivityPage, parseAdminActivityParams } from "@merqo/ui";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { listActivity } from "@/lib/admin/activity";
import { admin, LEGACY_ACTIONS } from "@/lib/admin/manifest";

// eslint-disable-next-line merqo-admin/access-check -- a title needs membership only; the page body calls requireAdmin, which gate.test.ts proves
export function generateMetadata() {
  return adminMetadata("Admin activity");
}

export default async function AdminActivityLogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const state = parseAdminActivityParams(await searchParams, admin, {
    legacyActions: LEGACY_ACTIONS,
    vendorFilter: true,
  });
  const result = await listActivity(state);

  return (
    <AdminActivityPage
      manifest={admin}
      legacyActions={LEGACY_ACTIONS}
      state={state}
      result={result}
      vendorName={result?.vendorName}
      description="Dates are Singapore days."
      targetLabel="Target"
      LinkComponent={Link}
      FormComponent={Form}
    />
  );
}
