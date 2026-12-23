"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Printer } from "lucide-react";
import { ElevatedCard, PhoneFrame, usePrefersReducedMotion } from "@merqo/ui";
import { Badge, Button } from "@merqo/ui/primitives";
import type { PrintJobStatus } from "@/lib/print-jobs";
import { CONTAINER } from "./rhythm";
import { JobScreen, PrinterSlot } from "./screens";

/** Frames: 0 idle, 1 order queued, 2 sent, 3 printed with the label out. */
const FINAL_FRAME = 3;
const FRAME_AT_MS = [500, 1400, 2300];
const STATUS_BY_FRAME: PrintJobStatus[] = [
  "queued",
  "queued",
  "sent",
  "printed",
];

const REPLAY =
  "inline-flex min-h-11 items-center justify-center rounded-lg border-[1.5px] border-border px-4 text-sm font-semibold transition-colors hover:bg-muted active:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * Server render, no JavaScript and reduced motion all show the finished
 * frame. Only a client without a reduced-motion preference rewinds to frame 0
 * after mount and plays the order in.
 */
function useHeroPlay() {
  const reduced = usePrefersReducedMotion();
  const [frame, setFrame] = useState(FINAL_FRAME);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const timers = [
      setTimeout(() => setFrame(0), 0),
      ...FRAME_AT_MS.map((ms, i) => setTimeout(() => setFrame(i + 1), ms)),
    ];
    return () => timers.forEach(clearTimeout);
  }, [reduced, run]);
  return {
    frame,
    showReplay: !reduced && frame === FINAL_FRAME,
    replay: () => setRun((n) => n + 1),
  };
}

export function Hero() {
  const { frame, showReplay, replay } = useHeroPlay();
  return (
    <section className="pt-[clamp(40px,7vw,96px)] pb-[clamp(56px,8vw,112px)]">
      <div className={CONTAINER}>
        <div className="grid items-center gap-10 min-[960px]:grid-cols-[1.05fr_1fr] min-[960px]:gap-16">
          <div className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="outline">In build</Badge>
              <p className="text-muted-foreground text-[15px]">
                Built, not yet tried with vendors.
              </p>
            </div>
            <span className="bg-primary/12 text-primary mt-3.5 inline-flex items-center gap-2 self-start rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-[0.18em] uppercase">
              <Printer className="size-3.5" aria-hidden="true" />
              Order in · label out
            </span>
            <h1 className="font-display mt-[22px] text-[clamp(44px,6.4vw,80px)] leading-[1.02] font-semibold tracking-[-0.02em] text-balance">
              Every order, <br />
              printed for you.
            </h1>
            <p className="text-muted-foreground mt-6 max-w-[34em] text-[clamp(17px,1.6vw,20px)] leading-[1.55]">
              PrintKit turns each order from your QKit booth into a label on a
              NIIMBOT B1 printer. It connects over Bluetooth, so a phone, laptop
              or Raspberry Pi stays beside it to carry each label across.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button
                asChild
                size="lg"
                className="h-12 rounded-lg px-[26px] text-base font-semibold"
              >
                <Link href="/login">
                  Sign in
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 rounded-lg px-[26px] text-base font-semibold"
              >
                <a href="#how">See how</a>
              </Button>
            </div>
          </div>
          <div className="flex min-w-0 flex-col items-center gap-3">
            <ElevatedCard className="flex w-full max-w-[460px] items-start justify-center gap-4 p-6 sm:p-8">
              <PhoneFrame
                label="Helper phone"
                size="small"
                className="h-[260px] w-[170px] max-w-full min-w-0 sm:w-[190px]"
              >
                <JobScreen
                  status={STATUS_BY_FRAME[frame]}
                  showJob={frame >= 1}
                />
              </PhoneFrame>
              <PrinterSlot printed={frame >= FINAL_FRAME} />
            </ElevatedCard>
            <div className="flex min-h-11 items-center">
              {showReplay ? (
                <button type="button" onClick={replay} className={REPLAY}>
                  Replay
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
