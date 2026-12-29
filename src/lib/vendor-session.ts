import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { requireCurrentLegalAcceptance } from "@/lib/legal-gate";

type VendorSupabaseClient = Awaited<ReturnType<typeof createServerClient>>;
type SessionUser = NonNullable<
  Awaited<ReturnType<VendorSupabaseClient["auth"]["getUser"]>>["data"]["user"]
>;

// An auth server that cannot answer says nothing about the session.
export function isAuthUnavailable(
  error: { name?: string; status?: number } | null | undefined,
): boolean {
  return (
    error?.name === "AuthRetryableFetchError" || (error?.status ?? 0) >= 500
  );
}

export type SignedInSession =
  | { status: "ok"; supabase: VendorSupabaseClient; user: SessionUser }
  | { status: "signed-out" }
  | { status: "unavailable" };

// Sign-in check for the bridge's server actions. It never redirects, because a
// redirect unmounts the dashboard layout and drops the Bluetooth connection,
// and it has no terms check: a booth keeps printing while new terms wait.
export async function getSignedInSession(): Promise<SignedInSession> {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (user) return { status: "ok", supabase, user };
    return { status: isAuthUnavailable(error) ? "unavailable" : "signed-out" };
  } catch (err) {
    console.error("bridge: session check failed", err);
    return { status: "unavailable" };
  }
}

// Shared dashboard auth guard: gets a session-scoped Supabase client and the
// authenticated user, redirecting to /login if there isn't one. Also bounces
// a signed-in vendor with a stale/missing legal acceptance to /legal/accept —
// this is printkit's single vendor-gate entry point (dashboard/layout.tsx
// calls it), so the legal check lives here once rather than duplicated per
// call site.
export async function getVendorSession(): Promise<{
  supabase: VendorSupabaseClient;
  user: SessionUser;
}> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await requireCurrentLegalAcceptance(user.email);
  return { supabase, user };
}
