import type { ReactNode } from "react";
import { getVendorSession } from "@/lib/vendor-session";
import { getOrCreateVendorProfile } from "@/lib/merqo-vendor-profile";
import { signOutAction } from "@/app/actions/auth";
import { SiteFooter } from "@/components/site-footer";
import { accountLabel, FestiveBackdrop, FestiveStrip } from "@merqo/ui";
import { DashboardNav } from "./dashboard-nav";
import { BridgeProvider } from "./bridge/bridge-provider";
import { FestiveUnlessPlain } from "./festive-plain";

// A sweep or dispatch started here drains a 4G booth's queue after the response.
export const maxDuration = 300;

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { supabase, user } = await getVendorSession();
  const profile = await getOrCreateVendorProfile(supabase, user.id, null);

  const rawAvatar = user.user_metadata?.avatar_url;
  const avatarUrl = typeof rawAvatar === "string" ? rawAvatar : null;

  // One instant for every decoration, so the server HTML already holds them.
  const now = new Date().toISOString();

  return (
    <BridgeProvider vendorId={user.id}>
      {/* The phone designer marks itself; the footer and main padding then drop out so the page is exactly one viewport tall. */}
      <div className="group/dash flex min-h-screen flex-col max-sm:has-[[data-designer-phone]]:min-h-dvh">
        <div className="contents print:hidden">
          <DashboardNav
            signOut={signOutAction}
            accountName={accountLabel(user, profile.stall_name)}
            avatarUrl={avatarUrl}
            now={now}
          />
        </div>
        <FestiveUnlessPlain>
          <FestiveStrip now={now} />
        </FestiveUnlessPlain>
        {/* A flex column so the festive pattern can fill the room under a short page. */}
        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-5 py-7 print:block max-sm:group-has-[[data-designer-phone]]/dash:py-0">
          {children}
          <FestiveUnlessPlain>
            <FestiveBackdrop now={now} />
          </FestiveUnlessPlain>
        </main>
        <div className="contents print:hidden max-sm:group-has-[[data-designer-phone]]/dash:hidden">
          <SiteFooter />
        </div>
      </div>
    </BridgeProvider>
  );
}
