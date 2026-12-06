import type { ReactNode } from "react";
import { TextLink } from "@/components/text-link";
import { cn } from "@merqo/ui/primitives";

export type SetupStep = { done?: boolean; body: ReactNode };

/**
 * Dashed "nothing here yet" block with numbered steps, so the three places
 * that tell a vendor how to get printing started look and read the same.
 */
export function SetupStepsEmpty({
  heading,
  steps,
  headingId,
  className,
}: {
  heading: string;
  steps: SetupStep[];
  headingId?: string;
  className?: string;
}) {
  const currentIndex = steps.findIndex((step) => !step.done);
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "border-border bg-card rounded-xl border border-dashed p-5",
        className,
      )}
    >
      <h2 id={headingId} className="text-base font-semibold">
        {heading}
      </h2>
      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => {
          const current = index === currentIndex;
          let srState = "";
          if (step.done) srState = " (done)";
          else if (current) srState = " (next)";
          return (
            <li key={index} className="flex items-center gap-3 text-sm">
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                  step.done &&
                    "bg-primary text-primary-foreground border-primary",
                  current &&
                    "bg-magenta text-magenta-foreground border-magenta",
                  !step.done && !current && "text-muted-foreground",
                )}
              >
                {step.done ? "✓" : index + 1}
              </span>
              <span
                className={cn(step.done && "text-muted-foreground")}
                aria-current={current ? "step" : undefined}
              >
                {step.body}
                <span className="sr-only">{srState}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Booth lists are per account, so a different sign-in than QKit's looks like printing is off. */
function SignedInAs({ email }: { email: string }) {
  return (
    <span className="text-muted-foreground mt-1 block text-xs">
      Signed in as {email}. Use the same account in QKit.
    </span>
  );
}

export const DEFAULT_QKIT_URL = "https://qkit.merqo.io/";

/**
 * Only an http(s) URL is linked, so a bad env value never becomes a link; an
 * unset or unusable value falls back to the production qkit so the step always
 * has somewhere to go.
 */
export function safeQkitUrl(url: string | undefined): string {
  if (!url) return DEFAULT_QKIT_URL;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : DEFAULT_QKIT_URL;
  } catch {
    return DEFAULT_QKIT_URL;
  }
}

/** The steps for a vendor with no booth printing yet, worded the same everywhere. */
export function boothPrintingSteps(
  qkitUrl: string | undefined,
  email?: string,
): SetupStep[] {
  const qkit = safeQkitUrl(qkitUrl);
  return [
    {
      body: (
        <>
          In <TextLink href={qkit}>QKit</TextLink>, turn on printing for your
          booth.
          {email && <SignedInAs email={email} />}
        </>
      ),
    },
    {
      body: (
        <TextLink href="/dashboard/printers/new">
          Add your printer here.
        </TextLink>
      ),
    },
    {
      body: (
        <>
          Print a test label. Use the <strong>Print test label</strong> button
          on the Printers page.
        </>
      ),
    },
  ];
}
