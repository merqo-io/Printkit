import { EmptyState, PageHeader } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { adminMetadata, requireAdmin } from "@/lib/admin/access";
import {
  BENCH_LABEL_MAX,
  listBenchBooths,
  type BenchListResult,
} from "@/lib/admin/bench";
import { AdminMain } from "../admin-main";
import { BoothRow, CreateBoothForm } from "./bench-booths";

// eslint-disable-next-line merqo-admin/access-check -- a title needs membership only; the page body calls requireAdmin, which gate.test.ts proves
export function generateMetadata() {
  return adminMetadata("Admin bench booths");
}

function Booths({ result }: { result: BenchListResult }) {
  if (result.status === "failed") {
    return (
      <EmptyState
        role="alert"
        title="Could not load bench booths."
        actions={
          <Button asChild variant="outline" className="min-h-11">
            <a href="/admin/bench">Try again</a>
          </Button>
        }
      />
    );
  }
  if (result.booths.length === 0) {
    return <EmptyState title="No bench booths yet." />;
  }
  return (
    <ul className="divide-y rounded-lg border">
      {result.booths.map((booth) => (
        <BoothRow key={booth.id} booth={booth} maxLength={BENCH_LABEL_MAX} />
      ))}
    </ul>
  );
}

export default async function AdminBenchPage() {
  const { user } = await requireAdmin();
  const result = await listBenchBooths(user.id);

  return (
    <AdminMain className="space-y-6">
      <PageHeader title="Bench booths" />
      <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
        <CreateBoothForm maxLength={BENCH_LABEL_MAX} />
        <Booths result={result} />
      </div>
    </AdminMain>
  );
}
