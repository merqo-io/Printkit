import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@merqo/ui";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { getNavUser } from "@/lib/nav-user";

export const metadata: Metadata = {
  title: "Guides",
  description: "Help pages for setting up PrintKit printers.",
};

const GUIDES = [
  {
    href: "/guides/bluetooth-printers",
    title: "Bluetooth printers",
    summary:
      "Print labels with a Bluetooth printer, why it needs a second device, and what to do instead.",
  },
] as const;

export default async function GuidesIndex() {
  const user = await getNavUser();
  return (
    <div className="flex min-h-screen flex-col">
      <SiteNav user={user} />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-12">
        <PageHeader
          title="Guides"
          description="Help for setting up PrintKit, no sign-in needed."
        />
        <ul className="space-y-3">
          {GUIDES.map((guide) => (
            <li key={guide.href}>
              <Link
                href={guide.href}
                className="bg-card hover:border-primary/40 focus-visible:ring-ring/60 block min-h-11 rounded-xl border p-4 transition-colors outline-none focus-visible:ring-[3px]"
              >
                <span className="font-display block text-lg font-bold tracking-tight">
                  {guide.title}
                </span>
                <span className="text-muted-foreground mt-1 block text-sm">
                  {guide.summary}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter showSignIn />
    </div>
  );
}
