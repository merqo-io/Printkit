import { EmptyState, PageHeader, StatTile } from "@merqo/ui";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import { getOverview } from "@/lib/admin/overview";
import { AdminMain } from "./admin-main";

// eslint-disable-next-line merqo-admin/access-check -- a title needs membership only; the page body calls requireAdmin, which gate.test.ts proves
export function generateMetadata() {
  return adminMetadata("Admin overview");
}

const NOT_LOADED = "Could not load. Reload to try again.";

function Figure({
  label,
  count,
  caption,
}: {
  label: string;
  count: number | null;
  caption: string;
}) {
  return (
    <StatTile
      card
      label={label}
      value={count === null ? "Not loaded" : count.toLocaleString("en-SG")}
      caption={count === null ? NOT_LOADED : caption}
    />
  );
}

export default async function AdminOverviewPage() {
  await requireAdmin();
  const { failed, stuck, unrouted, received, printed, printers } =
    await getOverview();

  const attention = [
    {
      label: "Failed jobs",
      count: failed,
      caption: "Created in the last 24 hours",
    },
    {
      label: "Stuck jobs",
      count: stuck,
      caption: "Right now, waiting past their time limit",
    },
    {
      label: "Jobs with no booth",
      count: unrouted,
      caption: "Right now, waiting for a booth",
    },
  ].filter((item) => item.count !== 0);

  return (
    <AdminMain>
      <PageHeader title="Overview" />
      <section aria-labelledby="attention" className="mt-6">
        <h2 id="attention" className="text-lg font-semibold">
          Needs attention
        </h2>
        {attention.length === 0 ? (
          <EmptyState size="compact" title="Nothing needs attention." />
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {attention.map((item) => (
              <Figure key={item.label} {...item} />
            ))}
          </div>
        )}
      </section>
      <section aria-labelledby="numbers" className="mt-8">
        <h2 id="numbers" className="text-lg font-semibold">
          Key numbers
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Figure
            label="Jobs received"
            count={received}
            caption="Last 24 hours"
          />
          <Figure
            label="Jobs printed"
            count={printed}
            caption="Last 24 hours"
          />
          <Figure
            label="Printers offline"
            count={printers?.offline ?? null}
            caption={`Right now, of ${printers?.total ?? 0} that report status. Feie and virtual printers are not counted.`}
          />
        </div>
      </section>
    </AdminMain>
  );
}
