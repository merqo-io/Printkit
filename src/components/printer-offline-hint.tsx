import Link from "next/link";

const OFFLINE_HINT: Record<string, string> = {
  cloud_poll: "Check it is on and connected to WiFi.",
  vendor_cloud: "Check it is on and has signal.",
  bridge: "Connect it from this page on a phone or computer with Chrome.",
};

// The virtual printer shares the cloud_poll connector but runs in a browser
// tab, so the WiFi advice would mislead.
const OFFLINE_HINT_BY_CATALOG: Record<string, string> = {
  virtual: "Open the virtual printer page and press Start for this booth.",
};

export function offlineHintText(printer: {
  catalog_id: string;
  connector: string;
}): string {
  return (
    OFFLINE_HINT_BY_CATALOG[printer.catalog_id] ??
    OFFLINE_HINT[printer.connector] ??
    "Check the printer is on."
  );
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
      <Link
        href={href}
        className="text-foreground -my-3 inline-block py-3 underline max-md:whitespace-nowrap"
      >
        {linkLabel}
      </Link>
    </p>
  );
}
