import { PageHeader } from "@merqo/ui";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { listShowcaseVendors } from "@/lib/admin/showcase";
import { listActiveLocations } from "@/lib/print-locations";
import { AdminMain } from "../admin-main";
import { VirtualPrinterPanel } from "./virtual-printer-panel";

// eslint-disable-next-line merqo-admin/access-check -- a title needs membership only; the page body calls requireAdmin, which gate.test.ts proves
export function generateMetadata() {
  return adminMetadata("Admin virtual printer");
}

export default async function AdminVirtualPrinterPage() {
  const { user } = await requireAdmin();
  const [own, showcase] = await Promise.all([
    listActiveLocations(user.id),
    listShowcaseVendors(),
  ]);
  const accounts = showcase.status === "ok" ? showcase.accounts : [];
  const showcaseGroups = await Promise.all(
    accounts
      .filter((account) => account.vendorId !== user.id)
      .map(async (account) => ({
        key: account.vendorId,
        label: account.label,
        showcase: true,
        locations: await listActiveLocations(account.vendorId),
      })),
  );
  const groups = [
    { key: user.id, label: "Your booths", showcase: false, locations: own },
    ...showcaseGroups,
  ].filter((group) => group.locations.length > 0);

  return (
    <AdminMain className="space-y-6">
      <PageHeader
        responsive
        title="Virtual printer"
        description="A test printer that prints to this page. It uses the same connection a real cloud printer uses, so you can check the whole path without hardware."
      />

      {showcase.status === "failed" && (
        <p role="alert" className="text-muted-foreground text-sm">
          Showcase booths could not be loaded. Reload the page to try again.
        </p>
      )}

      {groups.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No booths have printing enabled yet. Turn it on in QKit&apos;s booth
          settings first.
        </p>
      ) : (
        <VirtualPrinterPanel groups={groups} />
      )}
    </AdminMain>
  );
}
