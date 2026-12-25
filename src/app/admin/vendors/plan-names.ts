import type { Plan } from "@/lib/admin/vendor-rule";

export const PLAN_NAMES: Record<Plan["kind"], string> = {
  paid: "Paid",
  pass: "Event pass",
  free: "Free",
};
