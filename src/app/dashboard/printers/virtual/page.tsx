import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContainer, PageHeader } from "@merqo/ui";
import { PrintersBackLink } from "@/components/printers-back-link";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { getVendorSession } from "@/lib/vendor-session";
import { listActiveLocations } from "@/lib/print-locations";
import { VirtualPrinterPanel } from "./virtual-printer-panel";

export const metadata: Metadata = {
  title: "Virtual printer",
};

export default async function VirtualPrinterPage() {
  const { user } = await getVendorSession();
  if (
    process.env.VERCEL_ENV === "production" &&
    !(await isPlatformAdmin(user.id))
  ) {
    notFound();
  }
  const locations = await listActiveLocations(user.id);

  return (
    <PageContainer width="form" className="space-y-6">
      <PageHeader
        responsive
        eyebrow="Printers"
        title="Virtual printer"
        description="A test printer that prints to this page. It uses the same connection a real cloud printer uses, so you can check the whole path without hardware."
        back={<PrintersBackLink />}
      />

      <div>
        {locations.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No booths have printing enabled yet. Turn it on in QKit&apos;s booth
            settings first.
          </p>
        ) : (
          <VirtualPrinterPanel locations={locations} />
        )}
      </div>
    </PageContainer>
  );
}
