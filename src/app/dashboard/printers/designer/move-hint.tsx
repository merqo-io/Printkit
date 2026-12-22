/** Spoken description of the keyboard controls, referenced by each canvas element. */
export function MoveHint() {
  return (
    <p id="designer-move-hint" className="sr-only">
      Press the arrow keys to move this field by 1 millimetre, or hold Shift to
      move it by 10. Hold Alt or Ctrl with the arrow keys to resize it instead:
      Right and Down grow it, Left and Up shrink it. You can also drag the
      handles around the selected field. On custom text, press Enter or F2 to
      edit the words, or double-click it.
    </p>
  );
}
