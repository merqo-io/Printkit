import {
  SetupStepsEmpty,
  safeQkitUrl,
  type SetupStep,
} from "@/components/setup-steps-empty";
import { TextLink } from "@/components/text-link";

export type FirstRunProgress = {
  hasBooth: boolean;
  hasPrinter: boolean;
  hasPrintedJob: boolean;
};

/** Whether the vendor has finished every first-run step. */
function isFirstRunComplete(p: FirstRunProgress): boolean {
  return p.hasBooth && p.hasPrinter && p.hasPrintedJob;
}

/** Numbered setup steps for a vendor who has not printed a label yet. */
export function FirstRunPanel({
  progress,
  qkitUrl,
  email,
}: {
  progress: FirstRunProgress;
  qkitUrl?: string;
  /** Signed-in account, shown so a printkit/qkit account mismatch is obvious. */
  email?: string | null;
}) {
  if (isFirstRunComplete(progress)) return null;

  const qkit = safeQkitUrl(qkitUrl);
  const raw: (SetupStep & { done: boolean })[] = [
    {
      done: progress.hasBooth,
      body: (
        <>
          In <TextLink href={qkit}>QKit</TextLink>, turn on printing for your
          booth.
          {email && !progress.hasBooth && (
            <span className="text-muted-foreground mt-1 block text-xs">
              Signed in as {email}. Use the same account in QKit.
            </span>
          )}
        </>
      ),
    },
    {
      done: progress.hasPrinter,
      body: (
        <TextLink href="/dashboard/printers/new">Add your printer.</TextLink>
      ),
    },
    {
      done: progress.hasPrintedJob,
      body: (
        <>
          <TextLink href="/dashboard/printers">Print a test label.</TextLink>{" "}
          Tap <strong>Print test label</strong> next to your printer.
        </>
      ),
    },
  ];
  // A step only counts once every earlier step is done, so the marks stay in
  // order even when old jobs exist without a printer.
  const steps = raw.map((step, index) => ({
    ...step,
    done: raw.slice(0, index + 1).every((s) => s.done),
  }));

  return (
    <SetupStepsEmpty
      heading="Get your first label printing"
      headingId="first-run-heading"
      steps={steps}
    />
  );
}
