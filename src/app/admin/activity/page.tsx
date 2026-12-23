import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AuditLogTable,
  EmptyState,
  FORM_LABEL_CLASS,
  PageHeader,
} from "@merqo/ui";
import { Button, Input } from "@merqo/ui/primitives";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import {
  ACTIVITY_PAGE_SIZE,
  listActivity,
  parseActivityParams,
  type ActivityFilters,
  type ActivityResult,
} from "@/lib/admin/activity";
import { ActivityPager } from "./activity-pager";

export function generateMetadata() {
  return adminMetadata("Admin activity");
}

const FIELDS = [
  { name: "action", label: "Action contains", type: "text" },
  { name: "from", label: "From", type: "date" },
  { name: "to", label: "To", type: "date" },
] as const;

function Results({
  result,
  page,
  query,
  filtered,
}: {
  result: Exclude<ActivityResult, { status: "past-end" }>;
  page: number;
  query: string;
  filtered: boolean;
}) {
  if (result.status === "failed") {
    return (
      <EmptyState
        role="alert"
        title="Could not load activity."
        actions={
          <Button asChild variant="outline" className="min-h-11">
            <a href={`/admin/activity?${query}`}>Try again</a>
          </Button>
        }
      />
    );
  }
  if (result.total === 0) {
    return filtered ? (
      <EmptyState title="No results for these filters." />
    ) : (
      <EmptyState title="No admin activity yet." />
    );
  }
  return (
    <div className="space-y-4">
      <AuditLogTable entries={result.entries} />
      <ActivityPager
        page={page}
        pageCount={Math.ceil(result.total / ACTIVITY_PAGE_SIZE)}
        query={query}
      />
    </div>
  );
}

function Filters({
  filters,
  filtered,
}: {
  filters: ActivityFilters;
  filtered: boolean;
}) {
  return (
    <form
      // Remounts on a filter change so the inputs never show stale values.
      key={JSON.stringify(filters)}
      action="/admin/activity"
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      {FIELDS.map(({ name, label, type }) => (
        <div key={name} className="flex flex-col gap-1.5 sm:flex-1">
          <label htmlFor={name} className={FORM_LABEL_CLASS}>
            {label}
          </label>
          <Input
            id={name}
            name={name}
            type={type}
            defaultValue={filters[name]}
            className="min-h-11"
          />
        </div>
      ))}
      <Button type="submit" className="min-h-11">
        Filter
      </Button>
      {filtered ? (
        <Button asChild variant="ghost" className="min-h-11">
          <Link href="/admin/activity">Clear</Link>
        </Button>
      ) : null}
    </form>
  );
}

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const { filters, page } = parseActivityParams(await searchParams);
  const set = Object.entries(filters).filter(([, value]) => value);
  const query = new URLSearchParams(set).toString();
  const result = await listActivity(filters, page);
  if (result.status === "past-end") redirect(`/admin/activity?${query}`);

  return (
    <div className="space-y-6">
      <PageHeader title="Activity" />
      <Filters filters={filters} filtered={set.length > 0} />
      <Results
        result={result}
        page={page}
        query={query}
        filtered={set.length > 0}
      />
    </div>
  );
}
