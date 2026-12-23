import { createServerClient } from "@/lib/supabase/server";

/**
 * Lets an open bridge tab tell "signed out" from "cannot reach PrintKit". It
 * sits outside the proxy's protected paths, so the answer is a status rather
 * than a redirect.
 */
export async function GET() {
  const supabase = await createServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (user) return new Response(null, { status: 204 });
  // An auth server that cannot answer says nothing about the session.
  const unavailable =
    error?.name === "AuthRetryableFetchError" || (error?.status ?? 0) >= 500;
  return new Response(null, { status: unavailable ? 503 : 401 });
}
