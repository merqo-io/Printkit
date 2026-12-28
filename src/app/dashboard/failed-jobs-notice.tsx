import Link from "next/link";
import { AlertDescription, Button } from "@merqo/ui/primitives";
import { WarningNotice } from "@/components/warning-notice";

/** Overview callout for labels that did not print in the last day. */
export function FailedJobsNotice({ count }: { count: number }) {
  if (count <= 0) return null;

  return (
    <WarningNotice>
      <AlertDescription>
        <p>
          {count === 1 ? "1 label" : `${count} labels`} did not print in the
          last 24 hours.
        </p>
        <Button asChild className="mt-3">
          <Link href="/dashboard/history?status=failed">See failed labels</Link>
        </Button>
      </AlertDescription>
    </WarningNotice>
  );
}
