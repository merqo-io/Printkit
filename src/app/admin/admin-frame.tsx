"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AdminShell } from "@merqo/ui";
import { Wordmark } from "@/components/wordmark";

const TABS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/bench", label: "Bench booths" },
  { href: "/admin/virtual-printer", label: "Virtual printer" },
  { href: "/admin/activity", label: "Activity" },
];

export function AdminFrame({
  actions,
  children,
}: {
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <AdminShell
      wordmark={<Wordmark />}
      tabs={TABS}
      pathname={usePathname()}
      actions={actions}
      LinkComponent={Link}
    >
      <main className="mx-auto w-full max-w-5xl px-5 py-7">{children}</main>
    </AdminShell>
  );
}
