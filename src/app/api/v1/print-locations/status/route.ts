import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyKitAuth } from "@/lib/kit-auth";
import { resolveActiveLocation } from "@/lib/print-locations";
import { getPrinterByLocation, printerState } from "@/lib/printers";
import { sweepLocation } from "@/lib/job-dispatch";
import { getCatalogEntry } from "@/lib/printer-catalog";
import { locationManageUrl } from "@/lib/manage-url";
import {
  enforceIpLimit,
  enforceKitLimit,
  KIT_IP_LIMIT,
} from "@/lib/rate-limit";

// A sweep or dispatch started here drains a 4G booth's queue after the response.
export const maxDuration = 300;

const querySchema = z.object({ source_ref: z.string().trim().min(1).max(128) });

/**
 * A calling kit asks whether one of its locations has a printer and whether
 * that printer is reachable, so it can show the vendor a live status
 * without subscribing to printkit's own realtime channels. Every answer
 * names the printkit page for that location (`manage_url`), so the kit
 * links there without knowing printkit's routes.
 */
export async function GET(request: Request) {
  const ipLimited = await enforceIpLimit(request, "kit-ip", KIT_IP_LIMIT);
  if (ipLimited) return ipLimited;
  const auth = await verifyKitAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const kitLimited = await enforceKitLimit(auth.kitSlug);
  if (kitLimited) return kitLimited;

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    source_ref: url.searchParams.get("source_ref") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "source_ref is required" },
      { status: 400 },
    );
  }

  const location = await resolveActiveLocation(
    auth.kitSlug,
    parsed.data.source_ref,
  );
  if (!location) {
    return NextResponse.json({
      registered: false,
      printer: null,
      manage_url: locationManageUrl(url.origin, null, false),
    });
  }

  await sweepLocation(location.id);

  const printer = await getPrinterByLocation(location.id);
  if (!printer) {
    return NextResponse.json({
      registered: true,
      printer: null,
      manage_url: locationManageUrl(url.origin, location, false),
    });
  }

  return NextResponse.json({
    registered: true,
    printer: {
      display_name: printer.display_name,
      catalog_id: printer.catalog_id,
      connector: printer.connector,
      state: printerState(printer.last_seen_at, new Date(), printer.catalog_id),
      last_seen_at: printer.last_seen_at,
      hardware_verified:
        getCatalogEntry(printer.catalog_id)?.hardwareVerified ?? false,
    },
    manage_url: locationManageUrl(url.origin, location, true),
  });
}
