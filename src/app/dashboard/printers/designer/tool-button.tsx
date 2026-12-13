import { useId, useState, type ComponentType } from "react";
import { cn } from "@merqo/ui/primitives";

const button =
  "focus-visible:ring-ring hover:bg-muted inline-flex size-8 items-center justify-center rounded-md focus-visible:ring-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-pressed:bg-foreground aria-pressed:text-background pointer-coarse:size-10";

export function ToolButton({
  label,
  title,
  icon: Icon,
  pressed,
  blockedReason,
  onClick,
}: {
  label: string;
  title?: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  pressed?: boolean;
  /** Keeps the button focusable (unlike `disabled`) so the reason is reachable. */
  blockedReason?: string;
  onClick: () => void;
}) {
  const reasonId = useId();
  const [tapped, setTapped] = useState(false);
  const [seenReason, setSeenReason] = useState(blockedReason);
  // A reason that changed or went away must not leave a stale tap showing.
  if (seenReason !== blockedReason) {
    setSeenReason(blockedReason);
    setTapped(false);
  }
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={blockedReason || title || label}
        aria-pressed={pressed}
        aria-disabled={blockedReason ? true : undefined}
        aria-describedby={blockedReason ? reasonId : undefined}
        onClick={blockedReason ? () => setTapped(true) : onClick}
        onBlur={() => setTapped(false)}
        className={cn(button)}
      >
        <Icon aria-hidden={true} className="size-4" />
      </button>
      {blockedReason && (
        <span
          id={reasonId}
          className={cn(
            tapped ? "text-muted-foreground max-w-48 text-xs" : "sr-only",
          )}
        >
          {blockedReason}
        </span>
      )}
    </>
  );
}
