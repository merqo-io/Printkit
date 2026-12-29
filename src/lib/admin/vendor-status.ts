import type { AdminVendorRow } from "@merqo/ui/admin";
import { DAY_MS } from "@/lib/admin/job-filters";

export type VendorStatus = Extract<
  NonNullable<AdminVendorRow["status"]>,
  "attention" | "stuck" | "quiet" | "new" | "healthy"
>;

const NEW_DAYS = 3;
const SETUP_DAYS = 3;
export const RECENT_JOB_DAYS = 14;

const RANK: Record<VendorStatus, number> = {
  attention: 0,
  stuck: 1,
  quiet: 2,
  new: 3,
  healthy: 4,
};

/** Sort key for a status: lower is more urgent. */
export const statusRank = (status: VendorStatus) => RANK[status];

export type VendorSignals = {
  needsAttention: boolean;
  /** When the first booth of their own was made, or null without one. */
  firstBoothAt: string | null;
  hasPrinter: boolean;
  /** Real jobs created in the last `RECENT_JOB_DAYS` days. */
  recentJobs: number;
};

/**
 * First match wins. An offline printer changes nothing: printers are switched
 * off between events.
 */
export function vendorStatus(signals: VendorSignals, now: Date): VendorStatus {
  if (signals.needsAttention) return "attention";
  if (signals.firstBoothAt === null) return "stuck";
  const age = now.getTime() - Date.parse(signals.firstBoothAt);
  if (!signals.hasPrinter && age >= SETUP_DAYS * DAY_MS) return "stuck";
  if (signals.recentJobs > 0) return "healthy";
  return age < NEW_DAYS * DAY_MS ? "new" : "quiet";
}
