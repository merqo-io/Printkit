import type { Metadata } from "next";
import { getVendorSession } from "@/lib/vendor-session";
import { listActiveLocations } from "@/lib/print-locations";
import Link from "next/link";
import { EmptyState, PageHeader } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { safeQkitUrl } from "@/components/setup-steps-empty";
import { TextLink } from "@/components/text-link";
import { PrintersBackLink } from "@/components/printers-back-link";
import { PrinterPicker } from "./printer-picker";

export const metadata: Metadata = {
  title: "Choose a printer",
};

export default async function NewPrinterPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string }>;
}) {
  const { user } = await getVendorSession();
  const [locations, { location }] = await Promise.all([
    listActiveLocations(user.id),
    searchParams,
  ]);

  // A link that names a booth opens that booth or nothing: falling back to
  // another booth would set a printer up on the wrong one.
  const booth = location
    ? locations.find((item) => item.id === location)
    : locations[0];

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        responsive
        eyebrow="Printers"
        title="Choose a printer"
        back={<PrintersBackLink />}
        description={
          booth ? (
            `Which printer will print labels at ${booth.label}?`
          ) : (
            <>
              Turn printing on for a booth in{" "}
              <TextLink href={safeQkitUrl(process.env.NEXT_PUBLIC_QKIT_URL)}>
                QKit
              </TextLink>{" "}
              first.
            </>
          )
        }
      />

      {booth ? (
        <PrinterPicker
          locationId={booth.id}
          includeDev={process.env.VERCEL_ENV !== "production"}
          verifiedOnly={process.env.VERCEL_ENV === "production"}
        />
      ) : (
        <EmptyState
          title="No booth is ready for a printer"
          description={
            <>
              Turn on printing for a booth in{" "}
              <TextLink href={safeQkitUrl(process.env.NEXT_PUBLIC_QKIT_URL)}>
                QKit
              </TextLink>{" "}
              first, then come back to choose its printer.
              {user.email && (
                <span className="text-muted-foreground mt-2 block text-xs">
                  Signed in as {user.email}. Use the same account in QKit.
                </span>
              )}
            </>
          }
          primaryAction={
            <Button asChild>
              <Link href="/dashboard/printers">Back to printers</Link>
            </Button>
          }
        />
      )}
    </div>
  );
}
