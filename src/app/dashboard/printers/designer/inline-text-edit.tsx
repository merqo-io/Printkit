import { useEffect, useRef, type CSSProperties } from "react";
import { CUSTOM_TEXT_MAX_LENGTH } from "@/lib/sticker-template";
import { textProblem } from "./text-content";

/**
 * Edits a custom text box in place on the sticker. Enter or leaving the box
 * commits (one Undo step), Escape cancels. Empty or invalid text keeps the old
 * text rather than leaving an invisible element.
 */
export function InlineTextEdit({
  value,
  style,
  onCommit,
  onDraft,
  onDone,
}: {
  value: string;
  style: CSSProperties;
  onCommit: (text: string) => void;
  /** Whether the box holds text that would be lost if the page were left now. */
  onDraft: (unsaved: boolean) => void;
  /** `refocus` is true when a key ended the edit, so the element takes focus back. */
  onDone: (refocus: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  // One frame later so a closing menu's focus trap has let go and cannot blur the editor.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // The box can unmount without finishing, when its element goes away.
  const report = useRef(onDraft);
  useEffect(() => {
    report.current = onDraft;
  });
  useEffect(() => () => report.current(false), []);

  function finish(commit: boolean, refocus: boolean) {
    // Enter unmounts the input, and the browser may blur it on the way out.
    if (finished.current) return;
    finished.current = true;
    const text = ref.current?.value ?? value;
    if (commit && text !== value && !textProblem(text)) onCommit(text);
    onDraft(false);
    onDone(refocus);
  }

  return (
    <input
      ref={ref}
      type="text"
      aria-label="Edit text on the sticker"
      defaultValue={value}
      onChange={(event) => {
        const text = event.target.value;
        onDraft(text !== value && !textProblem(text));
      }}
      maxLength={CUSTOM_TEXT_MAX_LENGTH}
      // Typing must not reach the canvas shortcuts (delete, arrows, undo) or start a drag.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true, true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(false, true);
        }
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onBlur={() => finish(true, false)}
      className="absolute z-20 min-w-0 leading-tight outline-2 outline-primary"
      // Fixed ink so light or filled text stays legible while typing.
      style={{ ...style, color: "black", backgroundColor: "white" }}
    />
  );
}

/** Enter or F2 on a focused custom text box starts editing it. */
export function startsEdit(event: { key: string; repeat: boolean }): boolean {
  return (event.key === "Enter" || event.key === "F2") && !event.repeat;
}
