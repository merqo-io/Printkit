import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { RECOVERY_WINDOW_COOKIE } from "@/lib/recovery-window";
import { safeRedirectPath } from "@merqo/ui";
import type { Database } from "@/lib/types";

const DEFAULT_SIGNED_IN_PATH = "/dashboard";

function isProtectedPath(path: string): boolean {
  return path.startsWith("/dashboard");
}

// Staff pages keep their session fresh but never redirect to sign-in, which
// would reveal that they exist; their own gate answers with a 404.
function isStaffPath(path: string): boolean {
  return ["/admin", "/mfa"].some((p) => path === p || path.startsWith(`${p}/`));
}

// A signed-in visitor has no use for the sign-in form, except where the page
// must still be shown: a failed OAuth callback (`?error=`) explains itself
// there, and an open password-reset window can lead back to it.
function bouncesSignedInVisitor(request: NextRequest): boolean {
  const { pathname, searchParams } = request.nextUrl;
  return (
    pathname === "/login" &&
    !searchParams.has("error") &&
    !request.cookies.has(RECOVERY_WINDOW_COOKIE)
  );
}

function isAuthTokenCookieName(name: string): boolean {
  return name.startsWith("sb-") && name.includes("-auth-token");
}

// Names that appear twice in the raw Cookie header: a host-only cookie from
// before the shared .merqo.io domain, plus the domain-scoped one. The parsed
// cookie jar keeps one per name, so only the raw header shows the pair.
function duplicatedAuthCookieNames(request: NextRequest): string[] {
  const seen = new Set<string>();
  const duplicated = new Set<string>();
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const name = part.split("=")[0].trim();
    if (!isAuthTokenCookieName(name)) continue;
    if (seen.has(name)) duplicated.add(name);
    seen.add(name);
  }
  return [...duplicated];
}

// A Set-Cookie with no Domain expires only the host-only copy, leaving the
// domain-scoped one. Runs on every request until the duplicate is gone.
// `writtenThisPass` holds the names @supabase/ssr just wrote this request:
// ResponseCookies keys by name, so clearing one would overwrite the fresh
// session, and the next request retries instead.
function clearHostOnlyDuplicates(
  request: NextRequest,
  response: NextResponse,
  writtenThisPass: ReadonlySet<string>,
) {
  if (!process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN) return;
  for (const name of duplicatedAuthCookieNames(request)) {
    if (writtenThisPass.has(name)) continue;
    response.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const cookiesWrittenBySupabase = new Set<string>();

  const supabase = createServerClient<Database, "printkit">(
    publicEnv.supabaseUrl,
    publicEnv.supabasePublishableKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
            cookiesWrittenBySupabase.add(name);
          });
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
      db: { schema: "printkit" },
      cookieOptions: process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN
        ? { domain: process.env.NEXT_PUBLIC_AUTH_COOKIE_DOMAIN }
        : undefined,
    },
  );

  const bounce = bouncesSignedInVisitor(request);

  const isProtected = isProtectedPath(request.nextUrl.pathname);

  if (!isProtected && !bounce && !isStaffPath(request.nextUrl.pathname)) {
    clearHostOnlyDuplicates(
      request,
      supabaseResponse,
      cookiesWrittenBySupabase,
    );
    return supabaseResponse;
  }

  let user: User | null = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  if (bounce) {
    if (!user) {
      clearHostOnlyDuplicates(
        request,
        supabaseResponse,
        cookiesWrittenBySupabase,
      );
      return supabaseResponse;
    }
    const target = safeRedirectPath(
      request.nextUrl.searchParams.get("next"),
      DEFAULT_SIGNED_IN_PATH,
    );
    const redirectResponse = NextResponse.redirect(
      new URL(target, request.nextUrl.origin),
    );
    // A token refreshed by getUser above would be lost with the pass-through
    // response, so it rides along on the redirect.
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    clearHostOnlyDuplicates(
      request,
      redirectResponse,
      cookiesWrittenBySupabase,
    );
    return redirectResponse;
  }

  if (!user && isProtected) {
    const { pathname, search } = request.nextUrl;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    // The login page returns the vendor to `next` after sign-in. The overview
    // is where sign-in lands by default, so it is not recorded.
    if (pathname + search !== DEFAULT_SIGNED_IN_PATH) {
      url.searchParams.set("next", pathname + search);
    }
    const redirectResponse = NextResponse.redirect(url);
    clearHostOnlyDuplicates(
      request,
      redirectResponse,
      cookiesWrittenBySupabase,
    );
    return redirectResponse;
  }

  clearHostOnlyDuplicates(request, supabaseResponse, cookiesWrittenBySupabase);
  return supabaseResponse;
}
