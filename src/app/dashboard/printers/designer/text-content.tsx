import { useRef, useState } from "react";
import {
  CUSTOM_TEXT_MAX_LENGTH,
  type StickerTemplate,
} from "@/lib/sticker-template";

type Element = StickerTemplate["elements"][number];

/** Why the text cannot be used, or an empty string when it can. */
export function textProblem(text: string): string {
  if (text.trim().length === 0) return "Enter at least 1 character.";
  return /\p{Cc}/u.test(text)
    ? "Line breaks and control characters are not allowed."
    : "";
}

/**
 * Keeps the typed text as a draft and only reports it while it is valid, so an
 * empty or over-long entry never reaches the schema; the previous text stays.
 */
export function TextContent({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (values: Partial<Element>, continuing?: boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const reported = useRef(false);
  const text = draft ?? value;
  const problem = textProblem(text);
  return (
    <div>
      <input
        aria-label="Text content"
        type="text"
        value={text}
        maxLength={CUSTOM_TEXT_MAX_LENGTH}
        disabled={disabled}
        aria-invalid={Boolean(problem)}
        aria-describedby="text-content-hint"
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          if (textProblem(next)) return;
          onChange({ text: next }, reported.current);
          reported.current = true;
        }}
        onBlur={() => {
          setDraft(null);
          reported.current = false;
        }}
        className="border-input bg-background w-full rounded-md border px-3 py-2 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:min-h-11"
      />
      <p
        id="text-content-hint"
        className="text-muted-foreground mt-1 flex justify-between text-xs"
      >
        <span role={problem ? "alert" : undefined}>{problem}</span>
        <span>
          {text.length}/{CUSTOM_TEXT_MAX_LENGTH}
        </span>
      </p>
    </div>
  );
}
