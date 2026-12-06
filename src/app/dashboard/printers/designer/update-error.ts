type Issue = { message: string; path?: PropertyKey[] };

const SIZE_KEYS: PropertyKey[] = ["widthMm", "heightMm"];

// A resize is auto-fitted before validation, so what still gets rejected is a
// size outside the allowed range, margins that leave no area, or a bad number.
export function rejectedEditMessage(issues: Issue[]): string {
  if (issues.some((issue) => SIZE_KEYS.includes(issue.path?.[0] ?? "")))
    return "Sticker size must be 20 to 200 mm wide and 20 to 500 mm long.";
  if (issues.some((issue) => issue.path?.[0] === "marginMm"))
    return "The margins leave no printable area on this sticker.";
  return "The label or a field extends outside the printable margins. Adjust the field or use a larger label.";
}
