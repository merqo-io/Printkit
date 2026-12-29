import { PageHeader } from "@merqo/ui";
import Link from "next/link";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { listBenchBooths } from "@/lib/admin/bench";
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
  const [bench, own, showcase] = await Promise.all([
    listBenchBooths(user.id),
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
        bench: false,
        locations: await listActiveLocations(account.vendorId),
      })),
  );
  // Bench first, so the default booth is one that cannot claim real labels.
  const groups = [
    {
      key: "bench",
      label: "Bench booths",
      showcase: false,
      bench: true,
      locations:
        bench.status === "ok"
          ? bench.booths.map(({ id, label }) => ({ id, label }))
          : [],
    },
    {
      key: user.id,
      label: "Your booths",
      showcase: false,
      bench: false,
      locations: own,
    },
    ...showcaseGroups,
  ].filter((group) => group.locations.length > 0);

  return (
    <AdminMain className="space-y-6">
      <PageHeader
        responsive
        title="Virtual printer"
        description="A test printer that prints to this page. It uses the same connection a real cloud printer uses, so you can check the whole path without hardware."
      />

      {bench.status === "failed" && (
        <p role="alert" className="text-muted-foreground text-sm">
          Bench booths could not be loaded. Reload the page to try again.
        </p>
      )}

      {showcase.status === "failed" && (
        <p role="alert" className="text-muted-foreground text-sm">
          Showcase booths could not be loaded. Reload the page to try again.
        </p>
      )}

      {groups.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No booths to test yet.{" "}
          <Link
            href="/admin/bench"
            className="text-foreground inline-flex min-h-11 items-center underline md:min-h-0"
          >
            Create a bench booth
          </Link>
          .
        </p>
      ) : (
        <VirtualPrinterPanel groups={groups} />
      )}
    </AdminMain>
  );
}
