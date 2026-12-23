import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import type { User } from "@supabase/supabase-js";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { createServerClient } from "@/lib/supabase/server";

// Signed-out visitors and non-admins get a 404 so the route stays hidden. /mfa
// uses this alone because it must be reachable below aal2.
export async function requireAdminMember(): Promise<{ user: User }> {
  const supabase = await createServerClient();
  const user = await supabase.auth
    .getUser()
    .then(({ data }) => data.user)
    .catch(() => null);
  if (!user || !(await isPlatformAdmin(user.id))) notFound();
  return { user };
}

// Every admin page and server action calls this itself: a layout check alone
// does not protect them.
export async function requireAdmin(): Promise<{ user: User }> {
  const member = await requireAdminMember();
  const supabase = await createServerClient();
  const level = await supabase.auth.mfa
    .getAuthenticatorAssuranceLevel()
    .catch(() => null);
  if (!level || level.error || level.data?.currentLevel !== "aal2") {
    redirect("/mfa");
  }
  return member;
}

// A static title is sent with the 404 and would name the hidden page.
export async function adminMetadata(title: string): Promise<Metadata> {
  await requireAdminMember();
  return { title };
}
