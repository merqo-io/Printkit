import Link from "next/link";
import { ArrowRight, Bluetooth, ListChecks, Tag } from "lucide-react";
import { ClosingCall, ElevatedCard, FaqRows } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { TextLink } from "@/components/text-link";
import { CONTAINER, SECTION_PAD_Y } from "./rhythm";

const H2 =
  "text-balance font-display text-[clamp(34px,4.4vw,54px)] font-semibold leading-[1.05] tracking-[-0.015em]";

const VALUES = [
  {
    icon: Tag,
    title: "A label for every order",
    body: "Order number, name and drink options print on the label, so the cup and the order never get separated.",
  },
  {
    icon: Bluetooth,
    title: "Prints on the NIIMBOT B1",
    body: "A small label printer that connects over Bluetooth, with an Android phone, a laptop or a Raspberry Pi beside it.",
  },
  {
    icon: ListChecks,
    title: "A record of every job",
    body: "Each print job is kept with its status, so you can see what printed and print it again if a label jams.",
  },
];

export const GUIDE_HREF = "/guides/bluetooth-printers";

export const LANDING_FAQ = [
  {
    q: "Where do the orders come from?",
    a: "From QKit. In QKit you turn on printing for your booth, and PrintKit queues each order as a print job for it. Printing labels needs a paid plan or an active event pass.",
  },
  {
    q: "Which printer do I need?",
    a: "A NIIMBOT B1. It is the label printer PrintKit has been tested with, and it connects over Bluetooth.",
  },
  {
    q: "Why does the printer need a second device beside it?",
    a: "A Bluetooth printer has no internet connection and only listens within about 10 metres, so a helper carries each label across. It can be an Android phone, a Windows laptop or a Mac running Chrome, or a Raspberry Pi. An iPad or iPhone cannot do it. The guide below has the steps.",
  },
];

export function LandingValue() {
  return (
    <section className={`border-t ${SECTION_PAD_Y}`}>
      <div className={CONTAINER}>
        <p className="text-primary font-mono text-xs tracking-[0.14em] uppercase">
          Why PrintKit
        </p>
        <h2 className={`${H2} mt-2.5 max-w-[16em]`}>
          Less shouting orders, more handing them over.
        </h2>
        <ul className="mt-10 grid gap-4 min-[720px]:grid-cols-3">
          {VALUES.map(({ icon: Icon, title, body }) => (
            <li key={title}>
              <ElevatedCard className="h-full space-y-3 p-6">
                <span className="bg-primary/12 text-primary grid size-10 place-items-center rounded-lg">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <p className="font-display text-xl font-semibold">{title}</p>
                <p className="text-muted-foreground">{body}</p>
              </ElevatedCard>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function LandingFaq() {
  return (
    <section id="faq" className={`scroll-mt-20 border-t ${SECTION_PAD_Y}`}>
      <div className={CONTAINER}>
        <div className="grid gap-10 min-[960px]:grid-cols-[1fr_1.4fr] min-[960px]:gap-16">
          <div>
            <p className="text-primary font-mono text-xs tracking-[0.14em] uppercase">
              Before you start
            </p>
            <h2 className={`${H2} mt-2.5`}>Questions vendors ask first.</h2>
          </div>
          <div className="space-y-6">
            <FaqRows rows={LANDING_FAQ} />
            <TextLink
              href={GUIDE_HREF}
              className="inline-flex min-h-11 items-center"
            >
              Read the Bluetooth printer guide
            </TextLink>
          </div>
        </div>
      </div>
    </section>
  );
}

export function LandingClosing() {
  return (
    <section className={SECTION_PAD_Y}>
      <div className={CONTAINER}>
        <ClosingCall
          heading="Get your orders printing."
          line="Connect your printer and send a test label."
          action={
            <Button asChild size="lg" className="h-12 rounded-lg px-[26px]">
              <Link href="/login">
                Sign in
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
          aside={
            <p className="text-lg leading-[1.55]">
              In QKit, turn on printing for your booth, then pick your printer.
            </p>
          }
        />
      </div>
    </section>
  );
}
