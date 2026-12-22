import type { ComponentProps } from "react";
import { Alert, cn } from "@merqo/ui/primitives";

/**
 * `Alert` in the warning colours. `@merqo/ui` only has `default` and
 * `destructive` variants, so the tint lives here once. These notices are on
 * the page at load rather than appearing in answer to an action, so they are a
 * `note`, not a live region that would interrupt a screen reader.
 */
export function WarningNotice({
  className,
  ...props
}: ComponentProps<typeof Alert>) {
  return (
    <Alert
      role="note"
      className={cn("border-warning/45 bg-warning/12", className)}
      {...props}
    />
  );
}
