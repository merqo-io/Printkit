import type { ReactNode } from "react";
import Link from "next/link";
import { EmptyState, PageHeader, Timestamp } from "@merqo/ui";
import { ADMIN_PAGE_SIZE } from "@merqo/ui/admin";
import { Badge, Button } from "@merqo/ui/primitives";
import { failureWords, STATUS_NAMES } from "@/lib/admin/job-words";
import type { OfflinePrinter, SupportLabel } from "@/lib/admin/support";
import {
  supportHref,
  SUPPORT_VIEWS,
  type SupportView,
} from "@/lib/admin/support-views";
import { catalogName, getCatalogEntry } from "@/lib/printer-catalog";
import { JobActions } from "./job-actions";

type View = {
  name: string;
  note: string;
  one: string;
  many: string;
  empty: string;
  failedRead: string;
};

const JOBS = { one: "print job", many: "print jobs" };

const VIEWS: Record<SupportView, View> = {
  failed: {
    ...JOBS,
    name: "Failed",
    note: "Created in the last 24 hours. Cancelled print jobs are not listed. Newest first.",
    empty: "No failed print jobs.",
    failedRead: "Could not load failed print jobs.",
  },
  stuck: {
    ...JOBS,
    name: "Stuck",
    note: "Waiting past their time limit. Newest first.",
    empty: "No stuck print jobs.",
    failedRead: "Could not load stuck print jobs.",
  },
  unrouted: {
    ...JOBS,
    name: "No booth",
    note: "Waiting for a booth. Newest first.",
    empty: "No print jobs are waiting for a booth.",
    failedRead: "Could not load print jobs with no booth.",
  },
  offline: {
    name: "Offline printers",
    note: "Never seen first, then longest offline. Feie and virtual printers are not counted.",
    one: "printer",
    many: "printers",
    empty: "No printers are offline.",
    failedRead: "Could not load offline printers.",
  },
};

function LinkButton({
  href,
  current,
  children,
}: {
  href: string;
  current?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      asChild
      variant={current ? "default" : "outline"}
      className="h-11 min-w-11 px-4"
    >
      <Link href={href} aria-current={current ? "true" : undefined}>
        {children}
      </Link>
    </Button>
  );
}

function VendorLink({ vendor }: { vendor: { id: string; name: string } }) {
  return (
    <Link
      href={`/admin/vendors/${vendor.id}`}
      className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
    >
      {vendor.name}
    </Link>
  );
}

const ROWS = "divide-y rounded-lg border";
const ROW = "space-y-1 px-5 py-3 text-sm wrap-anywhere";
// From `xl` a row's facts sit side by side, so a wide page is not mostly blank.
const WIDE_ROW =
  "xl:grid xl:grid-cols-3 xl:items-start xl:gap-x-6 xl:space-y-0";

export function LabelRows({ labels }: { labels: SupportLabel[] }) {
  return (
    <ul className={ROWS}>
      {labels.map((label) => (
        <li key={label.id} className={`${ROW} ${WIDE_ROW}`}>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 xl:justify-start">
              <VendorLink vendor={label.vendor} />
              <Badge
                variant={
                  label.status === "failed" ? "destructive" : "secondary"
                }
              >
                {STATUS_NAMES[label.status] ?? label.status}
              </Badge>
            </div>
            <p className="text-base font-semibold">
              {label.order ? `Order ${label.order}` : "No order number"}
            </p>
          </div>
          <div className="space-y-1">
            <p>
              {label.booth ?? "No booth"}
              <span className="text-muted-foreground">
                , {label.source_kit}
              </span>
            </p>
            <p className="text-muted-foreground tabular-nums">
              Created <Timestamp value={label.created_at} variant="datetime" />
            </p>
            {label.status === "failed" && (
              <p className="text-muted-foreground">
                {failureWords(label.failure_reason)}
              </p>
            )}
          </div>
          <div className="xl:justify-self-end">
            <JobActions
              jobId={label.id}
              order={label.order}
              status={label.status}
              failureReason={label.failure_reason}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function PrinterRows({ printers }: { printers: OfflinePrinter[] }) {
  return (
    <ul className={ROWS}>
      {printers.map((printer) => {
        const model = getCatalogEntry(printer.catalog_id);
        return (
          <li key={printer.id} className={`${ROW} ${WIDE_ROW}`}>
            <div>
              <VendorLink vendor={printer.vendor} />
            </div>
            <div className="space-y-1">
              <p>{printer.booth}</p>
              <p>
                {`${printer.display_name} (${model ? catalogName(model) : printer.catalog_id})`}
              </p>
            </div>
            <p className="text-muted-foreground tabular-nums">
              {printer.last_seen_at ? (
                <>
                  Last seen{" "}
                  <Timestamp value={printer.last_seen_at} variant="datetime" />
                </>
              ) : (
                "Never seen"
              )}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function Pager({
  page,
  pages,
  href,
}: {
  page: number;
  pages: number;
  href: (target: number) => string;
}) {
  if (pages <= 1 || page > pages) return null;
  return (
    <nav
      aria-label="Pagination"
      className="mt-3 flex flex-wrap items-center justify-between gap-3"
    >
      {page > 1 ? (
        <LinkButton href={href(page - 1)}>Previous page</LinkButton>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground text-sm">
        Page {page} of {pages}
      </span>
      {page < pages ? (
        <LinkButton href={href(page + 1)}>Next page</LinkButton>
      ) : (
        <span />
      )}
    </nav>
  );
}

function Results<T>({
  words,
  page,
  result: { rows, total },
  href,
  renderRows,
}: {
  words: View;
  page: number;
  result: { rows: T[]; total: number };
  href: (target: number) => string;
  renderRows: (rows: T[]) => ReactNode;
}) {
  if (total === 0) return <EmptyState title={words.empty} />;

  const pages = Math.ceil(total / ADMIN_PAGE_SIZE);
  const number = (value: number) => value.toLocaleString("en-SG");
  const first = (page - 1) * ADMIN_PAGE_SIZE + 1;
  const noun = total === 1 ? words.one : words.many;
  const range =
    total > rows.length && rows.length > 0
      ? `${number(first)} to ${number(first + rows.length - 1)} of `
      : "";
  return (
    <>
      <p
        role="status"
        className="text-muted-foreground mb-2 text-sm tabular-nums"
      >
        {`${range}${number(total)} ${noun}`}
      </p>
      {rows.length > 0 ? (
        renderRows(rows)
      ) : (
        <EmptyState
          title="That page is empty"
          description="The list is shorter than it was."
          actions={
            <LinkButton href={href(pages)}>Go to the last page</LinkButton>
          }
        />
      )}
      <Pager page={page} pages={pages} href={href} />
    </>
  );
}

export function SupportList<T>({
  view,
  page,
  vendor,
  result,
  renderRows,
}: {
  view: SupportView;
  page: number;
  vendor?: { id: string; name: string };
  /** null when the read failed. */
  result: { rows: T[]; total: number } | null;
  renderRows: (rows: T[]) => ReactNode;
}) {
  const words = VIEWS[view];
  const href = (target: number) =>
    supportHref(view, { vendor: vendor?.id, page: target });

  return (
    <>
      <PageHeader title="Support" />
      <nav aria-label="View" className="mt-6 flex flex-wrap gap-2">
        {SUPPORT_VIEWS.map((option) => (
          <LinkButton
            key={option}
            href={supportHref(option, { vendor: vendor?.id })}
            current={option === view}
          >
            {VIEWS[option].name}
          </LinkButton>
        ))}
      </nav>
      {vendor && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm wrap-anywhere">
            Vendor: <VendorLink vendor={vendor} />
          </p>
          <LinkButton href={supportHref(view)}>Show all vendors</LinkButton>
        </div>
      )}
      <p className="text-muted-foreground mt-4 mb-3 text-sm">{words.note}</p>
      {result ? (
        <Results
          words={words}
          page={page}
          result={result}
          href={href}
          renderRows={renderRows}
        />
      ) : (
        <div role="alert">
          <EmptyState
            title={words.failedRead}
            actions={
              // A plain anchor, so trying again always reloads from the server.
              <Button asChild variant="outline" className="h-11 px-4">
                <a href={href(page)}>Try again</a>
              </Button>
            }
          />
        </div>
      )}
    </>
  );
}
