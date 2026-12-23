import Link from "next/link";
import { getCatalogEntry } from "@/lib/printer-catalog";

const OFFLINE_HINT: Record<string, string> = {
  cloud_poll: "Check it is on and connected to WiFi.",
  vendor_cloud: "Check it is on and has signal.",
  bridge: "Connect it on a phone or computer with Chrome.",
};

const GENERIC_HINT = "Check the printer is on.";

// A dev-only model has no hardware to check and no setup page to link to.
function isDevOnly(catalogId: string): boolean {
  return getCatalogEntry(catalogId)?.devOnly === true;
}

export function offlineHintText(printer: {
  catalog_id: string;
  connector: string;
}): string {
  if (isDevOnly(printer.catalog_id)) return GENERIC_HINT;
  return OFFLINE_HINT[printer.connector] ?? GENERIC_HINT;
}

/**
 * The short "what to do" line under an offline booth, shared by Overview and
 * Printers so the advice never drifts. `href` is where the vendor goes next.
 */
export function PrinterOfflineHint({
  printer,
  href,
  linkLabel,
  className,
}: {
  printer: { catalog_id: string; connector: string };
  href: string;
  linkLabel: string;
  className?: string;
}) {
  return (
    <p className={className ?? "text-muted-foreground text-sm"}>
      {offlineHintText(printer)}{" "}
      {!isDevOnly(printer.catalog_id) && (
        <Link
          href={href}
          className="text-foreground -my-3 inline-block py-3 underline max-md:whitespace-nowrap"
        >
          {linkLabel}
        </Link>
      )}
    </p>
  );
}
