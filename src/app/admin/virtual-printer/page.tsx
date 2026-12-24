import { PageHeader } from "@merqo/ui";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { listActiveLocations } from "@/lib/print-locations";
import { VirtualPrinterPanel } from "./virtual-printer-panel";

export function generateMetadata() {
  return adminMetadata("Admin virtual printer");
}

export default async function AdminVirtualPrinterPage() {
  const { user } = await requireAdmin();
  const locations = await listActiveLocations(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        responsive
        title="Virtual printer"
        description="A test printer that prints to this page. It uses the same connection a real cloud printer uses, so you can check the whole path without hardware."
      />

      {locations.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No booths have printing enabled yet. Turn it on in QKit&apos;s booth
          settings first.
        </p>
      ) : (
        <VirtualPrinterPanel locations={locations} />
      )}
    </div>
  );
}
