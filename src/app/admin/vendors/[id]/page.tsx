import Link from "next/link";
import { notFound } from "next/navigation";
import {
  adminActivityHref,
  AdminVendorPage,
  Timestamp,
  type AdminAttentionItem,
  type AdminKeyFact,
} from "@merqo/ui";
import { merqoBaseUrl } from "@merqo/ui/kit-api";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { loadFailed } from "@/lib/admin/load-failed";
import { admin, LEGACY_ACTIONS } from "@/lib/admin/manifest";
import { supportHref } from "@/lib/admin/support-views";
import type { Attention } from "@/lib/admin/vendor-rule";
import { loadVendor, type VendorDetail } from "@/lib/admin/vendors";
import { PLAN_NAMES } from "../plan-names";
import { BoothsPanel, JobsPanel } from "./vendor-panels";

// eslint-disable-next-line merqo-admin/access-check -- a title needs membership only; the page body calls requireAdmin, which gate.test.ts proves
export function generateMetadata() {
  return adminMetadata("Admin vendor");
}

// Plans change only in the hub, which knows a vendor by email.
function planFact({ plan, email }: VendorDetail): AdminKeyFact {
  return {
    label: "Plan",
    value:
      plan.kind === "pass" ? (
        // The link lays its children out as flex items, which drops the space
        // between words and a date unless they share one element.
        <span>
          {PLAN_NAMES.pass} until{" "}
          <Timestamp value={plan.endsAt} variant="date" />
        </span>
      ) : (
        PLAN_NAMES[plan.kind]
      ),
    href: email
      ? `${merqoBaseUrl()}/admin/vendors/${encodeURIComponent(email)}`
      : undefined,
  };
}

function keyFacts(vendor: VendorDetail): AdminKeyFact[] {
  const lastJob = vendor.jobs[0]?.created_at;
  return [
    planFact(vendor),
    {
      label: "First booth",
      value: vendor.firstBoothAt ? (
        <Timestamp value={vendor.firstBoothAt} variant="date" />
      ) : (
        "None yet"
      ),
    },
    { label: "Booths", value: vendor.booths.length },
    { label: "Printers", value: vendor.printerCount },
    { label: "Jobs, last 14 days", value: vendor.recentJobCount },
    {
      label: "Last job",
      value: lastJob ? (
        <Timestamp value={lastJob} variant="datetime" />
      ) : (
        "None yet"
      ),
    },
  ];
}

function attentionItems(
  vendor: string,
  attention: Attention,
): AdminAttentionItem[] {
  const jobs = (n: number) => `${n} print ${n === 1 ? "job" : "jobs"}`;
  const { failed, stuck, unrouted } = attention;
  return [
    {
      id: "failed" as const,
      count: failed,
      title: `${jobs(failed)} failed in the last 24 hours`,
    },
    {
      id: "stuck" as const,
      count: stuck,
      title: `${jobs(stuck)} stuck waiting to print`,
    },
    {
      id: "unrouted" as const,
      count: unrouted,
      title: `${jobs(unrouted)} waiting with no matching booth`,
    },
  ]
    .filter((item) => item.count > 0)
    .map(({ id, title }) => ({ id, title, href: supportHref(id, { vendor }) }));
}

export default async function AdminVendorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();

  const { id } = await params;
  const vendor = await loadVendor(id).catch(loadFailed);
  if (vendor === undefined) notFound();

  return (
    <AdminVendorPage
      manifest={admin}
      legacyActions={LEGACY_ACTIONS}
      vendor={
        vendor && {
          name: vendor.name,
          status: vendor.status,
          facts: keyFacts(vendor),
          attention: attentionItems(vendor.id, vendor.attention),
          activity: vendor.activity,
        }
      }
      panels={
        vendor
          ? [
              {
                title: "Booths and printers",
                content: <BoothsPanel booths={vendor.booths} />,
              },
              {
                title: "Recent jobs",
                content: <JobsPanel jobs={vendor.jobs} />,
              },
            ]
          : []
      }
      activityHref={adminActivityHref("/admin/activity", {
        action: null,
        from: null,
        to: null,
        page: 1,
        vendor: id,
      })}
      LinkComponent={Link}
    />
  );
}
