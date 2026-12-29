"use client";

import { useEffect } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

/**
 * Job delivery: reuses Postgres's own replication feed (postgres_changes)
 * instead of a custom broadcast channel — a row arriving/transitioning to
 * status='queued' (a fresh qkit job, or a reprint's reset) tells the bridge
 * to look for work. Which job is next is the claim's decision, since events
 * can arrive out of order. The `filter` here is a query convenience;
 * print_jobs' own RLS is the real authorization boundary (see Plan 4's
 * Global Constraints). Re-subscribes on visibilitychange if the channel
 * isn't currently joined — Supabase Realtime silently drops a backgrounded
 * tab's connection after ~5 min (spec's documented Reliability mitigation).
 */
export function useJobDelivery(
  vendorId: string,
  locationId: string | null,
  onJobQueued: () => void,
): void {
  useEffect(() => {
    if (locationId === null) return;
    const supabase = createClient();
    const channel = supabase.channel(
      `printkit:job-delivery:${vendorId}:${locationId}`,
    );

    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "printkit",
          table: "print_jobs",
          filter: `location_id=eq.${locationId}`,
        },
        (payload: RealtimePostgresChangesPayload<{ status: string }>) => {
          if ("status" in payload.new && payload.new.status === "queued") {
            onJobQueued();
          }
        },
      )
      .subscribe();

    const onVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        channel.state !== "joined"
      ) {
        channel.subscribe();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      channel.unsubscribe();
    };
  }, [vendorId, locationId, onJobQueued]);
}
