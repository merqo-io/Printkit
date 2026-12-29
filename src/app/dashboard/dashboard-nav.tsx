"use client";

import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { usePathname } from "next/navigation";
import {
  DashboardNav as SharedDashboardNav,
  FestiveMotif,
  getSwitchKits,
} from "@merqo/ui";
import { BridgeHeaderStatus } from "./bridge/bridge-header-status";
import { isFestivePlain } from "./festive-plain";
import { GET_HELP, submitAccountFeedback } from "@/lib/account-menu-wiring";

const LINKS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/printers", label: "Printers" },
  { href: "/dashboard/history", label: "History" },
];

export function isActive(path: string, href: string): boolean {
  return href === "/dashboard" ? path === "/dashboard" : path.startsWith(href);
}

/**
 * Composes @merqo/ui's DashboardNav/AccountMenu — same shared-component
 * contract every sibling kit uses. No plan/tier/tour concept here, so
 * those optional props are simply omitted (see Plan 3 Global Constraints).
 */
export function DashboardNav({
  signOut,
  accountName,
  avatarUrl = null,
  now,
}: {
  signOut: () => Promise<void>;
  accountName: string;
  avatarUrl?: string | null;
  /** The server's current instant, so the festive ornament is in its HTML. */
  now?: string;
}) {
  const path = usePathname();

  return (
    <>
      <SharedDashboardNav
        festiveSwitch
        wordmark={
          // The ornament sits beside the link so the hover fade leaves it alone.
          <span className="relative flex shrink-0">
            <Link
              href="/dashboard"
              aria-label="PrintKit dashboard home"
              className="font-display text-3xl font-semibold tracking-tight outline-none transition-opacity hover:opacity-80 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Wordmark className="text-3xl" />
            </Link>
            {isFestivePlain(path) ? null : <FestiveMotif now={now} />}
          </span>
        }
        navLinks={LINKS}
        isActiveHref={(href) => isActive(path, href)}
        vendor={{
          name: accountName,
          avatarUrl: avatarUrl ?? undefined,
          // `subtitle` is the only line AccountMenu renders next to the trigger
          // and in the dropdown header; the label is already resolved upstream.
          subtitle: accountName,
        }}
        signOutAction={signOut}
        switchKits={getSwitchKits("printkit")}
        extraLink={{
          href: "/guides/bluetooth-printers",
          label: "Bluetooth guide",
        }}
        getHelp={GET_HELP}
        onFeedbackSubmit={submitAccountFeedback}
        feedbackSource="vendor"
        feedbackMetric="nps"
        showNps
        textSizeKey="printkit:scale:dashboard"
      />
      <BridgeHeaderStatus />
    </>
  );
}
