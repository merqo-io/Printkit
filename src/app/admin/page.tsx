import Link from "next/link";
import {
  ADMIN_VENDOR_STATUSES,
  AdminOverview,
  adminVendorListHref,
  AuditLogTable,
  EmptyState,
  type AdminOverviewAttentionItem,
  type AdminOverviewMetric,
  type AdminOverviewShortcutGroup,
  type AuditLogEntry,
} from "@merqo/ui";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { latestActivity } from "@/lib/admin/activity";
import { ATTENTION_WORDS } from "@/lib/admin/job-words";
import { admin, LEGACY_ACTIONS } from "@/lib/admin/manifest";
import {
  getOverview,
  type AffectedVendors,
  type Overview,
} from "@/lib/admin/overview";
import { supportHref } from "@/lib/admin/support-views";

// eslint-disable-next-line merqo-admin/access-check -- a title needs membership only; the page body calls requireAdmin, which gate.test.ts proves
export function generateMetadata() {
  return adminMetadata("Admin overview");
}

const ACTIVITY_LIMIT = 8;
// The words the Activity page shows, so one action never has two names.
const ACTION_LABELS = new Map<string, string>([
  ...Object.entries(admin.capabilities).map(
    ([name, capability]) => [name, capability.label] as const,
  ),
  ...LEGACY_ACTIONS.map((action) => [action.name, action.label] as const),
]);
const NOT_LOADED = "Could not load. Reload to try again.";

const PROBLEMS = [
  ["failed", "Failed jobs"],
  ["stuck", "Stuck jobs"],
  ["unrouted", "Jobs with no booth"],
] as const;

function othersAfter({ count, names }: { count: number; names: string[] }) {
  const more = count - names.length;
  if (more <= 0) return "";
  return ` and ${more} more ${more === 1 ? "vendor" : "vendors"}`;
}

function whoIsAffected({ count, names }: AffectedVendors) {
  if (!names) return "Vendor names could not be loaded.";
  return `At ${names.join(", ")}${othersAfter({ count, names })}.`;
}

const listHref = (status: "attention" | "stuck" | null) =>
  adminVendorListHref("/admin/vendors", {
    q: "",
    status,
    page: 1,
    filters: {},
  });

function stuckVendorRows(
  stuck: Overview["stuckVendors"],
): AdminOverviewAttentionItem[] {
  // Not "stuck", which is the id of the stuck jobs row.
  const id = "vendors-stuck";
  if (!stuck) {
    return [
      {
        id,
        title: "Stuck vendors could not be checked",
        detail: "Reload to try again.",
      },
    ];
  }
  const { count, named } = stuck;
  if (count === 0) return [];
  return [
    {
      id,
      title: count === 1 ? "1 vendor is stuck" : `${count} vendors are stuck`,
      detail: whoIsAffected({
        count,
        names: named && named.map(({ name, reason }) => `${name} (${reason})`),
      }),
      href: listHref("stuck"),
    },
  ];
}

function attentionItems(overview: Overview) {
  const unread = PROBLEMS.every(([view]) => overview[view] === null);
  if (unread && !overview.stuckVendors) return null;
  const jobRows = PROBLEMS.flatMap(
    ([view, label]): AdminOverviewAttentionItem[] => {
      const jobs = overview[view];
      const shops = overview.shops[view];
      if (jobs === null) {
        return [
          {
            id: view,
            title: `${label} could not be checked`,
            detail: "Reload to try again.",
          },
        ];
      }
      if (jobs === 0) return [];
      return [
        {
          id: view,
          title: ATTENTION_WORDS[view](jobs),
          detail: shops && whoIsAffected(shops),
          href: supportHref(view),
        },
      ];
    },
  );
  return [...jobRows, ...stuckVendorRows(overview.stuckVendors)];
}

const figure = (count: number | null) =>
  count === null ? "Not loaded" : count.toLocaleString("en-SG");

function keyNumbers(overview: Overview): AdminOverviewMetric[] | null {
  const { vendors, received, printed, printers } = overview;
  if ([vendors, received, printed, printers].every((v) => v === null)) {
    return null;
  }
  return [
    {
      label: "Vendors",
      value: figure(vendors?.total ?? null),
      detail: vendors
        ? `Right now: ${vendors.plans.paid} Paid, ${vendors.plans.pass} Event pass, ${vendors.plans.free} Free`
        : NOT_LOADED,
      href: "/admin/vendors",
    },
    {
      label: "Jobs received",
      value: figure(received),
      detail: received === null ? NOT_LOADED : "Last 24 hours",
    },
    {
      label: "Jobs printed",
      value: figure(printed),
      detail: printed === null ? NOT_LOADED : "Last 24 hours",
    },
    {
      label: "Printers offline",
      value: figure(printers?.offline ?? null),
      detail: printers
        ? `Right now, of ${printers.total} that report status. Feie and virtual printers are not counted.`
        : NOT_LOADED,
      href: supportHref("offline"),
    },
  ];
}

function statusShortcuts({ vendors }: Overview): AdminOverviewShortcutGroup {
  return {
    title: "Vendors by status right now",
    items: [
      ...(["attention", "stuck"] as const).map((status) => ({
        label: ADMIN_VENDOR_STATUSES[status].label,
        value: figure(vendors?.statuses[status] ?? null),
        href: listHref(status),
      })),
      {
        label: "All vendors",
        value: figure(vendors?.total ?? null),
        href: listHref(null),
      },
    ],
  };
}

function RecentActivity({
  entries,
  namesRead,
}: {
  entries: AuditLogEntry[] | null;
  namesRead: boolean;
}) {
  if (!entries) {
    return (
      <EmptyState
        role="alert"
        size="compact"
        title="Could not load recent activity. Reload to try again."
      />
    );
  }
  return (
    <div className="space-y-3">
      {!namesRead && (
        <p role="alert" className="text-muted-foreground text-sm">
          Names could not be loaded, so ids are shown.
        </p>
      )}
      <AuditLogTable
        entries={entries}
        formatAction={(name) => ACTION_LABELS.get(name) ?? name}
        emptyState={<EmptyState size="compact" title="No activity yet." />}
        LinkComponent={Link}
      />
    </div>
  );
}

export default async function AdminOverviewPage() {
  await requireAdmin();
  const overview = await getOverview();
  // After the overview, which has read the users the activity rows name.
  const activity = await latestActivity(ACTIVITY_LIMIT, overview.people);

  return (
    <AdminOverview
      attention={attentionItems(overview)}
      metrics={keyNumbers(overview)}
      activity={{
        content: (
          <RecentActivity
            entries={activity}
            namesRead={overview.people.emails !== null}
          />
        ),
        action: (
          <Link
            href="/admin/activity"
            className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
          >
            All activity
          </Link>
        ),
      }}
      shortcuts={[statusShortcuts(overview)]}
      LinkComponent={Link}
    />
  );
}
