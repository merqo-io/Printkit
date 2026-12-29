import { redirect } from "next/navigation";
import {
  checkLegalAcceptance as checkSharedLegalAcceptance,
  type LegalGateClient,
} from "@merqo/ui/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { merqoBaseUrl } from "@merqo/ui/kit-api";

/**
 * Is this vendor's terms + privacy acceptance current with the versions
 * @merqo/ui's LEGAL_VERSIONS requires? Merqo owns the acceptance record, so
 * the shared check asks it and caches the answer in printkit.legal_check_state.
 * A false answer routes the vendor to /legal/accept. It fails closed, except
 * that a current acceptance cached in the last 24 hours stands while merqo
 * gives no answer, so an outage there does not lock vendors out.
 */
export function checkLegalAcceptance(email: string): Promise<boolean> {
  return checkSharedLegalAcceptance(email, {
    // The shared check only uses the legal_check_state read and upsert, which
    // the printkit service client provides; the cast is the structural bridge.
    createClient: async () =>
      (await createServiceClient()) as unknown as LegalGateClient,
    customerSecret: process.env.MERQO_CUSTOMER_SECRET,
    merqoBaseUrl: merqoBaseUrl(),
  });
}

/**
 * Page/layout guard companion to the auth-gate helpers: bounce a signed-in
 * vendor with a stale or missing legal acceptance to the /legal/accept
 * interstitial. Called at the same point unauthenticated users are sent to
 * /login. A no-op when `email` is falsy (the caller has already handled the
 * no-session case) so it never runs after that redirect has fired.
 */
export async function requireCurrentLegalAcceptance(
  email: string | undefined | null,
): Promise<void> {
  if (email && !(await checkLegalAcceptance(email))) {
    redirect("/legal/accept");
  }
}
