const PAST_EDGE = "Element extends outside printable margins";

// A rejected edit explains itself; a resize that pushed fields out also points
// at "Match printer size" when the printer supports it.
export function rejectedEditMessage(
  issues: { message: string }[],
  resized: boolean,
  canMatchPrinter: boolean,
): string {
  const pastEdge = issues.some((issue) => issue.message === PAST_EDGE);
  if (resized && pastEdge) {
    return `Some fields extend past the new size. ${
      canMatchPrinter
        ? 'Press "Match printer size" to fit them, or move the fields first.'
        : "Move or shrink those fields first."
    }`;
  }
  return "The label or a field extends outside the printable margins. Adjust the field or use a larger label.";
}
