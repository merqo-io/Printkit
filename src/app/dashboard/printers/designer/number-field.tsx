import { useRef, useState } from "react";

const inputClass =
  "border-input bg-background mt-1 w-full rounded-md border px-3 py-2 pointer-coarse:min-h-11";

/**
 * Number input that keeps what the user is typing as text and only reports a
 * value on blur or Enter, so a half-typed number never reaches validation.
 * An empty or unparsable draft falls back to the current value. The second
 * argument to `onCommit` is true for every report after the first in one
 * editing session (focus to blur), so the caller can fold them into one Undo step.
 */
export function NumberField({
  label,
  value,
  step = "0.5",
  decimals,
  min,
  accepts = () => true,
  disabled = false,
  suffix,
  describedBy,
  onCommit,
}: {
  label: string;
  value: number;
  step?: string;
  /** Fixed decimals shown while not editing, e.g. 1 renders 3 as "3.0". */
  decimals?: number;
  min?: string;
  /** A typed number that is already fine is applied at once; others wait for blur or Enter. */
  accepts?: (value: number) => boolean;
  disabled?: boolean;
  /** Unit shown inside the field, for sighted users only; the label carries it for others. */
  suffix?: string;
  describedBy?: string;
  onCommit: (value: number, continuing: boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const reported = useRef(false);
  const parse = (text: string) => (text.trim() === "" ? NaN : Number(text));

  function report(parsed: number) {
    onCommit(parsed, reported.current);
    reported.current = true;
  }

  function commit() {
    if (draft === null) return;
    const parsed = parse(draft);
    setDraft(null);
    if (Number.isFinite(parsed) && parsed !== value) report(parsed);
    reported.current = false;
  }

  function type(text: string) {
    setDraft(text);
    const parsed = parse(text);
    if (Number.isFinite(parsed) && parsed !== value && accepts(parsed))
      report(parsed);
  }

  const input = (
    <input
      aria-label={label}
      aria-describedby={describedBy}
      type="number"
      step={step}
      min={min}
      disabled={disabled}
      value={
        draft ??
        (decimals === undefined ? String(value) : value.toFixed(decimals))
      }
      onChange={(event) => type(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
      }}
      className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-50 ${suffix ? "pr-10 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" : ""}`}
    />
  );
  if (!suffix) return input;
  return (
    <span className="relative block">
      {input}
      <span
        aria-hidden="true"
        className="text-muted-foreground pointer-events-none absolute top-1 right-3 bottom-0 flex items-center text-xs"
      >
        {suffix}
      </span>
    </span>
  );
}
