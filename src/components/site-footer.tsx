import Link from "next/link";
import { Footer } from "@merqo/ui";
import { Wordmark } from "@/components/wordmark";

/** Compact family footer, matching qkit; no faqHref because printkit has no /faq route. */
export function SiteFooter({
  showSignIn = false,
  reserveBackToTop = false,
}: {
  showSignIn?: boolean;
  /** Pass on pages that render BackToTop so the fixed button does not cover footer links. */
  reserveBackToTop?: boolean;
}) {
  return (
    <Footer
      kitName="printkit"
      tagline="a merqo kit"
      copyright="© 2026 merqo"
      showSignIn={showSignIn}
      reserveBackToTop={reserveBackToTop}
      layout="compact"
      wordmark={
        <Link
          href="/dashboard"
          aria-label="PrintKit home"
          className="text-lg transition-opacity hover:opacity-80"
        >
          <Wordmark className="text-lg" />
        </Link>
      }
    />
  );
}
