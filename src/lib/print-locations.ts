import { createServiceClient } from "@/lib/supabase/server";
import { BENCH_SOURCE_KIT } from "@/lib/test-print";

export type CreateLocationInput = {
  vendorId: string;
  sourceKit: string;
  sourceRef: string;
  label: string;
  active: boolean;
};

export type CreateLocationResult =
  { ok: true; id: string } | { ok: false; status: number; error: string };

export async function createOrUpdatePrintLocation(
  args: CreateLocationInput,
): Promise<CreateLocationResult> {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("print_locations")
    .upsert(
      {
        vendor_id: args.vendorId,
        source_kit: args.sourceKit,
        source_ref: args.sourceRef,
        label: args.label,
        active: args.active,
      },
      { onConflict: "source_kit,source_ref" },
    )
    .select("id")
    .single();

  if (error || !data) {
    console.error("createOrUpdatePrintLocation failed", error?.message);
    return { ok: false, status: 500, error: "Could not save print location." };
  }
  return { ok: true, id: data.id };
}

/** For a caller that must not mistake a failed lookup for "no such booth". */
export type LookupOptions = { throwOnError?: boolean };

export async function resolveActiveLocation(
  sourceKit: string,
  sourceRef: string,
  { throwOnError = false }: LookupOptions = {},
): Promise<{ id: string; vendorId: string } | null> {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("print_locations")
    .select("id, vendor_id")
    .eq("source_kit", sourceKit)
    .eq("source_ref", sourceRef)
    .eq("active", true)
    .maybeSingle();

  if (error) {
    console.error("resolveActiveLocation failed", error.message);
    if (throwOnError) throw new Error(error.message);
  }
  if (!data) return null;
  return { id: data.id, vendorId: data.vendor_id };
}

/**
 * Kits send their own booth id as location_ref while printkit locations carry
 * a generated source_ref, so the vendor's one-time choice is stored as an
 * alias. An alias pointing at an inactive or foreign location resolves to
 * nothing, leaving the job unrouted instead of stranding it.
 */
export async function resolveLocationAlias(
  vendorId: string,
  sourceKit: string,
  externalRef: string,
  { throwOnError = false }: LookupOptions = {},
): Promise<string | null> {
  const service = await createServiceClient();
  const { data: alias, error } = await service
    .from("location_aliases")
    .select("location_id")
    .eq("vendor_id", vendorId)
    .eq("source_kit", sourceKit)
    .eq("external_ref", externalRef)
    .maybeSingle();
  if (error) {
    console.error("resolveLocationAlias failed", error.message);
    if (throwOnError) throw new Error(error.message);
  }
  if (!alias) return null;

  const { data: location, error: locationError } = await service
    .from("print_locations")
    .select("id")
    .eq("id", alias.location_id)
    .eq("vendor_id", vendorId)
    .eq("active", true)
    .maybeSingle();
  if (locationError && throwOnError) throw new Error(locationError.message);
  return location?.id ?? null;
}

/** Remembers which booth a kit's location_ref means; the latest choice wins. */
export async function saveLocationAlias(args: {
  vendorId: string;
  sourceKit: string;
  externalRef: string;
  locationId: string;
}): Promise<boolean> {
  const service = await createServiceClient();
  const { error } = await service.from("location_aliases").upsert(
    {
      vendor_id: args.vendorId,
      source_kit: args.sourceKit,
      external_ref: args.externalRef,
      location_id: args.locationId,
    },
    { onConflict: "vendor_id,source_kit,external_ref" },
  );
  if (error) console.error("saveLocationAlias failed", error.message);
  return !error;
}

export async function listActiveLocations(
  vendorId: string,
): Promise<{ id: string; label: string; source_ref: string }[]> {
  const service = await createServiceClient();
  const { data, error } = await service
    .from("print_locations")
    .select("id, label, source_ref")
    .eq("vendor_id", vendorId)
    .eq("active", true)
    .neq("source_kit", BENCH_SOURCE_KIT)
    .order("created_at", { ascending: true });

  if (error || !data) {
    console.error("listActiveLocations failed", error?.message);
    return [];
  }
  return data;
}
