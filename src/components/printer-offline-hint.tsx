import Link from "next/link";
import { getCatalogEntry } from "@/lib/printer-catalog";

const OFFLINE_HINT: Record<string, string> = {
  cloud_poll: "Check it is on and connected to WiFi.",
  vendor_cloud: "Check it is on and has signal.",
  bridge:
    "Offline or paused? Connect it in Chrome, or check the Raspberry Pi is on. If paused, press Resume.",
};

const GENERIC_HINT = "Check the printer is on.";

export function offlineHintText(printer: {
  catalog_id: string;
  connector: string;
}): string {
  // A dev-only model has no hardware to check.
  if (getCatalogEntry(printer.catalog_id)?.devOnly) return GENERIC_HINT;
  return OFFLINE_HINT[printer.connector] ?? GENERIC_HINT;
}

/**
 * The short "what to do" line under an offline booth, shared by Overview and
 * Printers so the advice never drifts. `href` is where the vendor goes next,
 * left out when there is nowhere to send them.
 */
export function PrinterOfflineHint({
  printer,
  href,
  linkLabel,
  className,
}: {
  printer: { catalog_id: string; connector: string };
  href?: string;
  linkLabel?: string;
  className?: string;
}) {
  return (
    <p className={className ?? "text-muted-foreground text-sm"}>
      {offlineHintText(printer)}{" "}
      {href && (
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
