"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AdminShell, adminTabs } from "@merqo/ui";
import { Wordmark } from "@/components/wordmark";
import { admin } from "@/lib/admin/manifest";

export const ADMIN_TABS = adminTabs(admin);

export function AdminFrame({
  hubHref,
  account,
  children,
}: {
  hubHref: string;
  account: ReactNode;
  children: ReactNode;
}) {
  return (
    <AdminShell
      wordmark={<Wordmark />}
      tabs={ADMIN_TABS}
      pathname={usePathname()}
      hubHref={hubHref}
      account={account}
      LinkComponent={Link}
    >
      {children}
    </AdminShell>
  );
}
