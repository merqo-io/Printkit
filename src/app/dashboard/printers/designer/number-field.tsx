import { useState } from "react";

const inputClass =
  "border-input bg-background mt-1 w-full rounded-md border px-3 py-2 pointer-coarse:min-h-11";

/**
 * Number input that keeps what the user is typing as text and only reports a
 * value on blur or Enter, so a half-typed number never reaches validation.
 * An empty or unparsable draft falls back to the current value.
 */
export function NumberField({
  label,
  value,
  step = "0.5",
  min,
  accepts = () => true,
  onCommit,
}: {
  label: string;
  value: number;
  step?: string;
  min?: string;
  /** A typed number that is already fine is applied at once; others wait for blur or Enter. */
  accepts?: (value: number) => boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const parse = (text: string) => (text.trim() === "" ? NaN : Number(text));

  function commit() {
    if (draft === null) return;
    const parsed = parse(draft);
    setDraft(null);
    if (Number.isFinite(parsed) && parsed !== value) onCommit(parsed);
  }

  function type(text: string) {
    setDraft(text);
    const parsed = parse(text);
    if (Number.isFinite(parsed) && parsed !== value && accepts(parsed))
      onCommit(parsed);
  }

  return (
    <input
      aria-label={label}
      type="number"
      step={step}
      min={min}
      value={draft ?? String(value)}
      onChange={(event) => type(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
      }}
      className={inputClass}
    />
  );
}
