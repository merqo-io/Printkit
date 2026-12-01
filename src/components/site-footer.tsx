import Link from "next/link";
import { Footer } from "@merqo/ui";
import { Wordmark } from "@/components/wordmark";

/** Compact family footer, matching qkit; no faqHref because printkit has no /faq route. */
export function SiteFooter({ showSignIn = false }: { showSignIn?: boolean }) {
  return (
    <Footer
      kitName="printkit"
      tagline="a Merqo kit"
      copyright="© 2026 Merqo"
      showSignIn={showSignIn}
      layout="compact"
      wordmark={
        <Link
          href="/dashboard"
          aria-label="printkit home"
          className="text-lg transition-opacity hover:opacity-80"
        >
          <Wordmark className="text-lg" />
        </Link>
      }
    />
  );
}
