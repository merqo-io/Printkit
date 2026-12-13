import Link from "next/link";
import { Alert, AlertDescription, Button } from "@merqo/ui/primitives";
import { JOB_EXPIRY_MS } from "@/lib/job-expiry";

/** Overview callout for labels queued while the booth's printer is not connected. */
export function WaitingJobsNotice({ count }: { count: number }) {
  if (count <= 0) return null;
  const minutes = JOB_EXPIRY_MS / 60_000;

  return (
    <Alert role="status" className="border-warning/45 bg-warning/12">
      <AlertDescription>
        <p>
          {count === 1 ? "1 label is waiting." : `${count} labels waiting.`}{" "}
          Your printer isn&apos;t connected. Labels older than {minutes} minutes
          are dropped.
        </p>
        <Button asChild className="mt-3">
          <Link href="/dashboard/printers">Connect your printer</Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
}
