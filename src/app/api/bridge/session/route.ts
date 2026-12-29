import { createServerClient } from "@/lib/supabase/server";
import { isAuthUnavailable } from "@/lib/vendor-session";
import { checkLegalAcceptance } from "@/lib/legal-gate";

// Whether the dashboard layout would render rather than redirect to
// /legal/accept. It mirrors requireCurrentLegalAcceptance, which lets a user
// with no email through.
async function termsStatus(email: string | undefined): Promise<number> {
  if (!email) return 204;
  try {
    return (await checkLegalAcceptance(email)) ? 204 : 403;
  } catch (err) {
    console.error("bridge session: terms check failed", err);
    return 503;
  }
}

/**
 * Lets an open bridge tab tell "signed out" from "cannot reach PrintKit". It
 * sits outside the proxy's protected paths, so the answer is a status rather
 * than a redirect. `?gate=1` also answers 403 when a page render would be sent
 * to the terms page.
 */
export async function GET(request: Request) {
  const supabase = await createServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (!user) {
    return new Response(null, { status: isAuthUnavailable(error) ? 503 : 401 });
  }
  const gated = new URL(request.url).searchParams.get("gate") === "1";
  return new Response(null, {
    status: gated ? await termsStatus(user.email) : 204,
  });
}
