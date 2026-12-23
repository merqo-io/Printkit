import { redirect } from "next/navigation";
import { AuthShell } from "@merqo/ui";
import { Wordmark } from "@/components/wordmark";
import { adminMetadata, requireAdminMember } from "@/lib/admin/access";
import { createServerClient } from "@/lib/supabase/server";
import { MfaForm } from "./mfa-form";

export function generateMetadata() {
  return adminMetadata("Two-step sign-in");
}

// Lives outside /admin so the aal2 gate on /admin cannot loop back here.
export default async function MfaPage() {
  await requireAdminMember();
  const supabase = await createServerClient();
  const { data: level } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (level?.currentLevel === "aal2") redirect("/admin");

  const { data: factors, error } = await supabase.auth.mfa.listFactors();
  // Offering setup to someone who may already have a factor would mislead.
  if (error) throw new Error("Could not read sign-in factors");
  const verified = factors.totp[0] ?? null;
  const staleFactorIds = factors.all
    .filter((f) => f.factor_type === "totp" && f.status === "unverified")
    .map((f) => f.id);

  return (
    <AuthShell
      wordmark={<Wordmark className="text-3xl" />}
      title="Two-step sign-in"
    >
      <MfaForm
        verifiedFactorId={verified?.id ?? null}
        staleFactorIds={staleFactorIds}
      />
    </AuthShell>
  );
}
