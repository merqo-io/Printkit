export const LOGO_HINT_ID = "designer-logo-hint";

export const LOGO_HINT =
  "PNG or JPEG, up to 512 KB and 1024 by 1024 pixels. The logo prints as a black and white image.";

/** Visible limits under the toolbar while there is no logo; the Add menu's Logo entry carries the same text as its tooltip. */
export function LogoHint({
  hasBooth,
  hasLogo,
}: {
  hasBooth: boolean;
  hasLogo: boolean;
}) {
  if (!hasBooth || hasLogo) return null;
  return (
    <p id={LOGO_HINT_ID} className="text-muted-foreground text-xs">
      Logo: {LOGO_HINT}
    </p>
  );
}
