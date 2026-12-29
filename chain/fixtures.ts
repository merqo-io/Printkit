import { randomBytes, randomUUID } from "node:crypto";
import { mintDeviceCredential } from "@/lib/device-credentials";
import { hashApiKey } from "@/lib/kit-auth";
import { createServiceClient } from "@/lib/supabase/server";

export type Booth = {
  kitSlug: string;
  kitSecret: string;
  callbackUrl: string;
  callbackSecret: string;
  vendorId: string;
  locationRef: string;
  agentToken: string;
};

function check(step: string, error: { message: string } | null): void {
  if (error) throw new Error(`${step}: ${error.message}`);
}

/**
 * Removes whatever a run created, including after a half-finished seed. Jobs go
 * first: their booth reference does not cascade from the vendor.
 */
export async function removeBooth(booth: Partial<Booth>): Promise<void> {
  const supabase = await createServiceClient();
  if (booth.vendorId) {
    for (const table of ["print_jobs", "print_batches"] as const) {
      const { error } = await supabase
        .from(table)
        .delete()
        .eq("vendor_id", booth.vendorId);
      check(`delete ${table}`, error);
    }
    const { error } = await supabase.auth.admin.deleteUser(booth.vendorId);
    check("delete vendor", error);
  }
  if (booth.kitSlug) {
    const { error } = await supabase
      .from("kit_api_keys")
      .delete()
      .eq("kit_slug", booth.kitSlug);
    check("delete kit key", error);
  }
}

/**
 * A paid vendor with one booth and an online Bridge-mode printer, called by one
 * kit that wants status callbacks. Every id is random so reruns on the same
 * stack never collide. `booth` is filled as rows are created, so the caller can
 * remove a partial seed.
 */
export async function seedBooth(booth: Partial<Booth>): Promise<Booth> {
  const supabase = await createServiceClient();
  const run = randomUUID().slice(0, 8);
  const kit = {
    kitSlug: `chain-${run}`,
    kitSecret: randomBytes(32).toString("hex"),
    callbackUrl: `https://kit-${run}.chain.invalid/print-status`,
    callbackSecret: randomBytes(32).toString("hex"),
  };
  const { error: kitError } = await supabase.from("kit_api_keys").insert({
    kit_slug: kit.kitSlug,
    secret_hash: hashApiKey(kit.kitSecret),
    callback_url: kit.callbackUrl,
    callback_secret: kit.callbackSecret,
  });
  check("insert kit key", kitError);
  Object.assign(booth, kit);

  const email = `vendor-${run}@chain.invalid`;
  const { data: user, error: userError } = await supabase.auth.admin.createUser(
    {
      email,
      email_confirm: true,
    },
  );
  if (userError || !user.user) {
    throw new Error(`create vendor: ${userError?.message}`);
  }
  const vendorId = user.user.id;
  booth.vendorId = vendorId;

  // The push path Merqo uses: the table takes no direct inserts.
  const { data: applied, error: entitlementError } = await supabase.rpc(
    "apply_vendor_entitlement",
    {
      p_email: email,
      p_tier: "paid",
      p_founder: false,
      p_stats_window: "24h",
      p_event_pass_starts_at: null,
      p_event_pass_ends_at: null,
      p_valid_until: null,
      p_issued_at: new Date().toISOString(),
    },
  );
  check("apply entitlement", entitlementError);
  if (applied !== "stored") throw new Error(`apply entitlement: ${applied}`);

  const locationRef = `booth-${run}`;
  const { data: location, error: locationError } = await supabase
    .from("print_locations")
    .insert({
      vendor_id: vendorId,
      source_kit: kit.kitSlug,
      source_ref: locationRef,
      label: "Chain test booth",
    })
    .select("id")
    .single();
  if (!location) throw new Error(`insert booth: ${locationError?.message}`);

  const { data: printer, error: printerError } = await supabase
    .from("printers")
    .insert({
      vendor_id: vendorId,
      location_id: location.id,
      catalog_id: "niimbot-b1",
      connector: "bridge",
      driver: "niimbot",
      display_name: "Chain test printer",
      label_width_mm: 50,
      label_height_mm: 30,
      last_seen_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (!printer) throw new Error(`insert printer: ${printerError?.message}`);

  const agentToken = await mintDeviceCredential(
    printer.id,
    "bridge_agent_token",
  );
  if (!agentToken) throw new Error("mint agent token failed");

  return { ...kit, vendorId, locationRef, agentToken };
}
